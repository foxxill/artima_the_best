import { Injectable } from '@nestjs/common';
import {
  AccessTokenVerifier,
  type TokenVerification,
} from '../../../shared/kernel/web/auth/principal.js';
import { AccountRepository } from '../domain/account.repository.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';

/**
 * Реализация порта kernel-гарда. Роли и статус берутся из БД: отзыв прав,
 * выдача staff-роли и блокировка действуют сразу, не дожидаясь истечения токена.
 */
@Injectable()
export class IdentityAccessTokenVerifier extends AccessTokenVerifier {
  constructor(
    private readonly tokens: TokenIssuer,
    private readonly accounts: AccountRepository,
  ) {
    super();
  }

  async verify(token: string): Promise<TokenVerification> {
    const user = await this.tokens.verify(token);
    if (!user) {
      return { ok: false, reason: 'INVALID_TOKEN' };
    }

    const account = await this.accounts.findById(user.userId);
    if (!account || account.status === 'DELETED') {
      return { ok: false, reason: 'INVALID_TOKEN' };
    }
    if (account.status === 'BLOCKED') {
      return { ok: false, reason: 'ACCOUNT_BLOCKED' };
    }

    return {
      ok: true,
      principal: {
        userId: account.id,
        email: account.email,
        roles: account.roles,
        mfaEnabled: account.mfaEnabled,
      },
    };
  }
}
