import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { UsersService } from '../../users/index.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { AuthUser } from '../domain/auth-user.js';
import { defaultDisplayName } from '../domain/display-name.js';
import { MfaChallengeTokens } from '../domain/ports/mfa-challenge-tokens.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';
import type { AuthResult } from './auth-result.js';
import { MfaCodeVerifier } from './mfa-code-verifier.js';
import type { MfaChallengeBody } from './dto/mfa.dto.js';

/**
 * Второй шаг входа с 2FA (этап 3.5, `AUTH-06`): одноразовый токен из ответа `login`
 * меняется на сессию по коду из приложения или резервному коду. Пароль на этом шаге
 * уже проверен, поэтому ошибка кода — `401 MFA_CODE_INVALID`, а не `INVALID_CREDENTIALS`.
 */
@Injectable()
export class MfaChallengeUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly challenges: MfaChallengeTokens,
    private readonly codes: MfaCodeVerifier,
    private readonly tokens: TokenIssuer,
    private readonly users: UsersService,
  ) {}

  async execute(input: MfaChallengeBody): Promise<Result<AuthResult>> {
    const userId = await this.challenges.verify(input.challengeToken);
    if (!userId) {
      return err(
        DomainError.unauthorized(
          'MFA_CHALLENGE_INVALID',
          'Подтверждение входа истекло, войдите заново',
        ),
      );
    }

    const account = await this.accounts.findById(userId);
    if (!account || account.status === 'DELETED') {
      return err(DomainError.unauthorized('MFA_CHALLENGE_INVALID', 'Подтверждение входа недействительно'));
    }
    if (account.status !== 'ACTIVE') {
      return err(DomainError.forbidden('ACCOUNT_BLOCKED', 'Аккаунт заблокирован'));
    }

    const state = await this.accounts.findMfaState(userId);
    if (!state?.enabled || !state.secretEnc) {
      // 2FA сняли, пока шло подтверждение: пароль уже проверен, сессия выдаётся как обычно.
      return this.complete(account.id, account.email, account.roles);
    }

    if (!(await this.codes.verify(userId, state.secretEnc, input.code))) {
      await this.accounts.recordMfaEvent(userId, 'MFA_FAILED');
      return err(DomainError.unauthorized('MFA_CODE_INVALID', 'Неверный код подтверждения'));
    }

    return this.complete(account.id, account.email, account.roles);
  }

  private async complete(
    accountId: string,
    email: string,
    roles: AuthUser['roles'],
  ): Promise<Result<AuthResult>> {
    await this.accounts.touchLastLogin(accountId, new Date());
    const profile = await this.users.ensureProfile(accountId, defaultDisplayName(email));
    const user: AuthUser = { userId: accountId, email, roles };
    const token = await this.tokens.issue(user);
    return ok({ token, user, profile });
  }
}