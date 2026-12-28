import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { CurrentPrincipalOptional } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import { OptionalAuthGuard } from '../../../shared/kernel/web/auth/optional-auth.guard.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { HttpRequestLike, HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  AuthService,
  SessionService,
  setAuthCookie,
  setAuthCookies,
  type Role,
} from '../../identity/index.js';
import {
  acceptInvitationSchema,
  type AcceptInvitationBody,
} from '../application/dto/team.dto.js';
import {
  TeamService,
  type AcceptedInvitation,
  type PublicInvitationView,
} from '../application/team.service.js';

/** Минимум от запроса, нужный сессии: адрес клиента и user-agent. */
interface SessionRequest extends HttpRequestLike {
  ip?: string;
}

export interface AcceptInvitationResponse extends AcceptedInvitation {
  readonly user: {
    readonly userId: string;
    readonly email: string;
    readonly roles: readonly Role[];
  };
}

/**
 * Приглашение в команду бренда (этап 3.4, `AUTH-07`): публичная карточка, принятие
 * (с входом или регистрацией) и отказ. Маршрут живёт в `shops`, потому что владелец
 * приглашения — бренд; аккаунт создаёт `identity` через свой публичный сервис.
 */
@Controller('auth/invitations')
export class InvitationsController {
  constructor(
    private readonly team: TeamService,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Карточка приглашения без входа: бренд, роль, срок и признак существования аккаунта. */
  @Get(':token')
  get(@Param('token') token: string): Promise<PublicInvitationView> {
    return this.team.getInvitation(token);
  }

  /**
   * Принятие приглашения. Вошедший пользователь получает роль в команде и свежий
   * access-cookie; новый аккаунт регистрируется паролем из тела запроса.
   */
  @Post(':token/accept')
  @HttpCode(200)
  @UseGuards(OptionalAuthGuard)
  async accept(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(acceptInvitationSchema)) body: AcceptInvitationBody,
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<AcceptInvitationResponse> {
    if (principal) {
      const accepted = await this.team.acceptInvitation(token, principal.userId);
      const user = await this.auth.buildUser(principal.userId);
      // Роль `SELLER` выдана только что: старый токен её не содержит.
      setAuthCookie(response, await this.auth.issueToken(user), this.config);
      return { ...accepted, user: toUserResponse(user) };
    }

    const invitation = await this.team.getInvitation(token);
    if (!body.password) {
      throw DomainError.validation(
        'VALIDATION_ERROR',
        'Для регистрации по приглашению нужен пароль',
        { field: 'password' },
      );
    }
    const registered = await this.auth.registerAccount(invitation.email, body.password);
    if (!registered.ok) {
      throw registered.error;
    }

    const accountId = registered.value.user.userId;
    const accepted = await this.team.acceptInvitation(token, accountId);
    const user = await this.auth.buildUser(accountId);
    const accessToken = await this.auth.issueToken(user);
    const session = await this.sessions.start(accountId, sessionMeta(request));
    setAuthCookies(response, { accessToken, ...session }, this.config);
    return { ...accepted, user: toUserResponse(user) };
  }

  /** Отказ от приглашения: работает и без входа — ссылка из письма самодостаточна. */
  @Post(':token/decline')
  @HttpCode(204)
  async decline(@Param('token') token: string): Promise<void> {
    await this.team.declineInvitation(token);
  }
}

function toUserResponse(user: {
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly Role[];
}): AcceptInvitationResponse['user'] {
  return { userId: user.userId, email: user.email, roles: user.roles };
}

function sessionMeta(request: SessionRequest): { userAgent: string | null; ip: string | null } {
  const header = request.headers['user-agent'];
  const userAgent = Array.isArray(header) ? (header[0] ?? null) : (header ?? null);
  return {
    userAgent: userAgent ? userAgent.slice(0, 512) : null,
    ip: request.ip ?? null,
  };
}
