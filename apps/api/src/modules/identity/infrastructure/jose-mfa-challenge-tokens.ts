import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { MFA_CHALLENGE_PURPOSE, MFA_CHALLENGE_TTL } from '../domain/mfa-policy.js';
import { MfaChallengeTokens } from '../domain/ports/mfa-challenge-tokens.js';

const ALGORITHM = 'HS256';

/**
 * Токен подтверждения входа с 2FA (этап 3.5): короткоживущий JWT с назначением
 * `purpose = mfa_challenge`. Тот же секрет, что у access-токена, но `TokenIssuer.verify`
 * такие токены отклоняет — подменить access-cookie им нельзя.
 */
@Injectable()
export class JoseMfaChallengeTokens extends MfaChallengeTokens {
  private readonly secret: Uint8Array;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super();
    this.secret = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
  }

  async issue(userId: string): Promise<string> {
    return new SignJWT({ purpose: MFA_CHALLENGE_PURPOSE })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(MFA_CHALLENGE_TTL)
      .sign(this.secret);
  }

  async verify(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.secret, { algorithms: [ALGORITHM] });
      if (payload.purpose !== MFA_CHALLENGE_PURPOSE || typeof payload.sub !== 'string') {
        return null;
      }
      return payload.sub;
    } catch {
      return null;
    }
  }
}