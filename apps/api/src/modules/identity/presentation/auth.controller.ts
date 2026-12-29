import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { REFRESH_TOKEN_COOKIE } from '../../../shared/kernel/web/auth/auth.constants.js';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { GuestOrdersPort } from '../../../shared/kernel/orders/guest-orders.port.js';
import type { HttpRequestLike, HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { AuthService } from '../application/auth.service.js';
import { LoginUseCase } from '../application/login.use-case.js';
import { MfaChallengeUseCase } from '../application/mfa-challenge.use-case.js';
import { MfaService } from '../application/mfa.service.js';
import { RegisterUseCase } from '../application/register.use-case.js';
import { SessionService } from '../application/session.service.js';
import {
  claimOrdersSchema,
  type ClaimOrdersBody,
} from '../application/dto/claim-orders.dto.js';
import { loginSchema, type LoginBody } from '../application/dto/login.dto.js';
import {
  mfaChallengeSchema,
  mfaCodeSchema,
  type MfaChallengeBody,
  type MfaCodeBody,
} from '../application/dto/mfa.dto.js';
import { registerSchema, type RegisterBody } from '../application/dto/register.dto.js';
import type { AccountStatus, Role } from '../domain/account.entity.js';
import type { SessionMeta } from '../domain/session.entity.js';
import { clearAuthCookies, setAuthCookies } from './auth-cookie.js';

/** Минимум от запроса, нужный сессиям: cookie и адрес клиента. */
interface SessionRequest extends HttpRequestLike {
  cookies?: Record<string, string | undefined>;
  ip?: string;
}

export interface RefreshResponse {
  readonly user: AuthUserResponse;
}

export interface AuthUserResponse {
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly Role[];
}

export interface ProfileResponse {
  readonly id: string;
  readonly accountId: string;
  readonly displayName: string | null;
  readonly phone: string | null;
  readonly avatarUrl: string | null;
}

export interface AuthResponse {
  readonly user: AuthUserResponse;
  readonly profile: ProfileResponse;
}

/**
 * Вход с включённой 2FA (этап 3.5, `AUTH-06`): пароль верный, сессия ещё не выдана —
 * клиент обязан прислать `challengeToken` и код из приложения в `POST /auth/2fa/challenge`.
 */
export interface MfaChallengeResponse {
  readonly mfaRequired: true;
  readonly challengeToken: string;
}

export type LoginResponse = AuthResponse | MfaChallengeResponse;

export interface MfaStatusResponse {
  readonly enabled: boolean;
  /** Роль аккаунта в `MFA_ENFORCED_ROLES`: 2FA обязательна (`D-16`). */
  readonly required: boolean;
  readonly recoveryCodesLeft: number;
  readonly requiredAt: Date | null;
}

export interface MeResponse extends AuthUserResponse {
  readonly status: AccountStatus;
  readonly mfa: MfaStatusResponse;
}

export interface MfaSetupResponse {
  readonly secret: string;
  readonly otpauthUri: string;
}

export interface MfaVerifyResponse {
  readonly recoveryCodes: readonly string[];
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly registerUseCase: RegisterUseCase,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly mfaChallenge: MfaChallengeUseCase,
    private readonly guestOrders: GuestOrdersPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('register')
  @HttpCode(201)
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterBody,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<AuthResponse> {
    const result = await this.registerUseCase.execute(body);
    if (!result.ok) {
      throw result.error;
    }

    await this.startSession(request, response, result.value.user.userId, result.value.token);
    return { user: result.value.user, profile: result.value.profile };
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginBody,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<LoginResponse> {
    const result = await this.loginUseCase.execute(body);
    if (!result.ok) {
      throw result.error;
    }

    // Включённая 2FA: ни cookie, ни серверной сессии — только одноразовый токен.
    if (result.value.mfaRequired) {
      return { mfaRequired: true, challengeToken: result.value.challengeToken };
    }

    const { token, user, profile } = result.value;
    await this.startSession(request, response, user.userId, token);
    return { user, profile };
  }

  /**
   * Второй фактор входа (этап 3.5, `AUTH-06`): обмен одноразового токена и кода
   * из приложения (или резервного кода) на сессию. Пароль здесь уже не нужен.
   */
  @Post('2fa/challenge')
  @HttpCode(200)
  async challengeMfa(
    @Body(new ZodValidationPipe(mfaChallengeSchema)) body: MfaChallengeBody,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<AuthResponse> {
    const result = await this.mfaChallenge.execute(body);
    if (!result.ok) {
      throw result.error;
    }

    const { token, user, profile } = result.value;
    await this.startSession(request, response, user.userId, token);
    return { user, profile };
  }

  /** Начало подключения приложения-аутентификатора: секрет и `otpauth://`-ссылка. */
  @Post('2fa/setup')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  setupMfa(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<MfaSetupResponse> {
    return this.mfa.setup(principal.userId, principal.email);
  }

  /** Подтверждение кода: включает 2FA и один раз показывает резервные коды. */
  @Post('2fa/verify')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  verifyMfa(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(mfaCodeSchema)) body: MfaCodeBody,
  ): Promise<MfaVerifyResponse> {
    return this.mfa.verify(principal.userId, body.code);
  }

  /** Отключение 2FA по действующему коду; для обязательных ролей — `409`. */
  @Post('2fa/disable')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async disableMfa(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(mfaCodeSchema)) body: MfaCodeBody,
  ): Promise<void> {
    await this.mfa.disable(principal.userId, principal.roles, body.code);
  }

  /**
   * Ротация сессии: старый refresh-токен отзывается, выдаётся новая пара.
   * Переиспользованный или просроченный токен — `401 INVALID_TOKEN` и чистка cookie.
   */
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<RefreshResponse> {
    const result = await this.sessions.refresh(
      request.cookies?.[REFRESH_TOKEN_COOKIE],
      sessionMeta(request),
    );
    if (!result.ok) {
      clearAuthCookies(response, this.config);
      throw result.error;
    }

    const { accessToken, refreshToken, csrfToken, user } = result.value;
    setAuthCookies(response, { accessToken, refreshToken, csrfToken }, this.config);
    return { user: { userId: user.userId, email: user.email, roles: user.roles } };
  }

  /** Выход отзывает серверную сессию и чистит cookie; без сессии — просто чистит. */
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<void> {
    await this.sessions.end(request.cookies?.[REFRESH_TOKEN_COOKIE]);
    clearAuthCookies(response, this.config);
  }

  /** Роли и статус — из БД: токен мог быть выдан до появления мастерской. */
  @Get('me')
  @UseGuards(AuthGuard)
  async me(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<MeResponse> {
    const account = await this.auth.getAccount(principal.userId);
    if (!account) {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }

    return {
      userId: account.id,
      email: account.email,
      roles: account.roles,
      status: account.status,
      mfa: await this.mfa.status(account),
    };
  }

  /**
   * Привязка гостевых заказов к аккаунту (`CRT-20`, этап 6.5): нужен вход и
   * magic-link из письма, выданный на тот же email. Заказы получают `buyerUserId`,
   * ссылка отзывается.
   */
  @Post('claim-orders')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  claimOrders(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(claimOrdersSchema)) body: ClaimOrdersBody,
  ): Promise<{ readonly claimed: number }> {
    return this.guestOrders.claimOrders({
      accountId: principal.userId,
      email: principal.email,
      token: body.token,
    });
  }

  /** Новая серверная сессия + полный набор cookie: access, refresh и csrf. */
  private async startSession(
    request: SessionRequest,
    response: HttpResponseLike,
    accountId: string,
    accessToken: string,
  ): Promise<void> {
    const session = await this.sessions.start(accountId, sessionMeta(request));
    setAuthCookies(response, { accessToken, ...session }, this.config);
  }
}

function sessionMeta(request: SessionRequest): SessionMeta {
  const header = request.headers['user-agent'];
  const userAgent = Array.isArray(header) ? (header[0] ?? null) : (header ?? null);
  return {
    userAgent: userAgent ? userAgent.slice(0, 512) : null,
    ip: request.ip ?? null,
  };
}
