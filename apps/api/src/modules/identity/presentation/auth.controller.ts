import { Body, Controller, Get, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { AuthService } from '../application/auth.service.js';
import { LoginUseCase } from '../application/login.use-case.js';
import { RegisterUseCase } from '../application/register.use-case.js';
import { loginSchema, type LoginBody } from '../application/dto/login.dto.js';
import { registerSchema, type RegisterBody } from '../application/dto/register.dto.js';
import type { AccountStatus, Role } from '../domain/account.entity.js';
import { clearAuthCookie, setAuthCookie } from './auth-cookie.js';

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
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('register')
  @HttpCode(201)
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterBody,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<AuthResponse> {
    const result = await this.registerUseCase.execute(body);
    if (!result.ok) {
      throw result.error;
    }

    setAuthCookie(response, result.value.token, this.config);
    return { user: result.value.user, profile: result.value.profile };
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginBody,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<AuthResponse> {
    const result = await this.loginUseCase.execute(body);
    if (!result.ok) {
      throw result.error;
    }

    setAuthCookie(response, result.value.token, this.config);
    return { user: result.value.user, profile: result.value.profile };
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) response: HttpResponseLike): void {
    clearAuthCookie(response, this.config);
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
}
