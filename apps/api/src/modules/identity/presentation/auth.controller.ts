import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { REFRESH_TOKEN_COOKIE } from '../../../shared/kernel/web/auth/auth.constants.js';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { HttpRequestLike, HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { AuthService } from '../application/auth.service.js';
import { LoginUseCase } from '../application/login.use-case.js';
import { RegisterUseCase } from '../application/register.use-case.js';
import { SessionService } from '../application/session.service.js';
import { loginSchema, type LoginBody } from '../application/dto/login.dto.js';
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

export interface MeResponse extends AuthUserResponse {
  readonly status: AccountStatus;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly registerUseCase: RegisterUseCase,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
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
  ): Promise<AuthResponse> {
    const result = await this.loginUseCase.execute(body);
    if (!result.ok) {
      throw result.error;
    }

    await this.startSession(request, response, result.value.user.userId, result.value.token);
    return { user: result.value.user, profile: result.value.profile };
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
    };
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
