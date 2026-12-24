import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import type { AuthUser } from '../domain/auth-user.js';
import {
  createCsrfToken,
  createRefreshToken,
  hashRefreshToken,
  parseTtlMs,
} from '../domain/refresh-token.js';
import type { SessionMeta } from '../domain/session.entity.js';
import { SessionRepository } from '../domain/session.repository.js';
import { AuthService } from './auth.service.js';

export interface StartedSession {
  readonly refreshToken: string;
  readonly csrfToken: string;
}

export interface RefreshedSession extends StartedSession {
  readonly accessToken: string;
  readonly user: AuthUser;
}

/**
 * Сессии входа (Gate 2): refresh-токен непрозрачный, в БД — только sha256.
 * Ротация на каждый refresh; повтор уже отозванного токена гасит всё семейство.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Новая сессия после register/login: своё семейство, свой refresh и CSRF. */
  async start(accountId: string, meta: SessionMeta): Promise<StartedSession> {
    const refreshToken = createRefreshToken();
    await this.sessions.create({
      accountId,
      familyId: randomUUID(),
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: this.refreshExpiry(),
      ...meta,
    });
    return { refreshToken, csrfToken: createCsrfToken() };
  }

  async refresh(
    refreshToken: string | undefined,
    meta: SessionMeta,
  ): Promise<Result<RefreshedSession>> {
    if (!refreshToken) {
      return err(invalidToken());
    }

    const current = await this.sessions.findByTokenHash(hashRefreshToken(refreshToken));
    if (!current) {
      return err(invalidToken());
    }
    if (current.revokedAt) {
      // Токен уже ротирован или отозван — значит, всплыла старая копия: гасим семейство.
      await this.sessions.revokeFamily(current.familyId);
      return err(invalidToken());
    }
    if (current.expiresAt.getTime() <= Date.now()) {
      await this.sessions.revoke(current.id);
      return err(invalidToken());
    }

    const account = await this.auth.getAccount(current.accountId);
    if (!account || account.status === 'DELETED') {
      await this.sessions.revokeFamily(current.familyId);
      return err(invalidToken());
    }
    if (account.status !== 'ACTIVE') {
      await this.sessions.revokeFamily(current.familyId);
      return err(DomainError.forbidden('ACCOUNT_BLOCKED', 'Аккаунт заблокирован'));
    }

    const nextToken = createRefreshToken();
    await this.sessions.rotate(current.id, {
      accountId: account.id,
      familyId: current.familyId,
      refreshTokenHash: hashRefreshToken(nextToken),
      expiresAt: this.refreshExpiry(),
      ...meta,
    });

    const user: AuthUser = { userId: account.id, email: account.email, roles: account.roles };
    const accessToken = await this.auth.issueToken(user);
    return ok({
      accessToken,
      refreshToken: nextToken,
      csrfToken: createCsrfToken(),
      user,
    });
  }

  /** Выход: отзываем текущую сессию, если refresh-токен ещё жив. */
  async end(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }
    const current = await this.sessions.findByTokenHash(hashRefreshToken(refreshToken));
    if (current && !current.revokedAt) {
      await this.sessions.revoke(current.id);
    }
  }

  private refreshExpiry(): Date {
    return new Date(Date.now() + parseTtlMs(this.config.JWT_REFRESH_TTL));
  }
}

function invalidToken(): DomainError {
  return DomainError.unauthorized('INVALID_TOKEN', 'Сессия недействительна, войдите заново');
}
