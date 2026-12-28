import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { isRole } from '../domain/account.entity.js';
import type { AuthUser } from '../domain/auth-user.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';

const ALGORITHM = 'HS256';

/** Один access-JWT в httpOnly cookie. Никакого refresh и таблицы сессий в MVP (§5). */
@Injectable()
export class JoseTokenIssuer extends TokenIssuer {
  private readonly secret: Uint8Array;
  private readonly ttl: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super();
    this.secret = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
    this.ttl = config.JWT_ACCESS_TTL;
  }

  async issue(user: AuthUser): Promise<string> {
    return new SignJWT({ email: user.email, roles: [...user.roles] })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(user.userId)
      .setIssuedAt()
      .setExpirationTime(this.ttl)
      .sign(this.secret);
  }

  async verify(token: string): Promise<AuthUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.secret, { algorithms: [ALGORITHM] });
      const { sub, email, roles, purpose } = payload;

      // Токен подтверждения 2FA (`mfa_challenge`) не является access-токеном (этап 3.5).
      if (purpose !== undefined) {
        return null;
      }

      if (typeof sub !== 'string' || typeof email !== 'string' || !Array.isArray(roles)) {
        return null;
      }

      return { userId: sub, email, roles: roles.filter(isRole) };
    } catch {
      return null;
    }
  }
}
