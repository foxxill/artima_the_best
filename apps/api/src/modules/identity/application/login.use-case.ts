import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { UsersService } from '../../users/index.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { AuthUser } from '../domain/auth-user.js';
import { defaultDisplayName } from '../domain/display-name.js';
import { isValidEmail, normalizeEmail } from '../domain/email.js';
import { PasswordHasher } from '../domain/ports/password-hasher.js';
import { MfaChallengeTokens } from '../domain/ports/mfa-challenge-tokens.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';
import type { AuthResult } from './auth-result.js';
import type { LoginBody } from './dto/login.dto.js';

/**
 * Итог проверки пароля (этап 3.5): либо готовая сессия, либо одноразовый токен
 * подтверждения — при включённой 2FA access-токен выдаётся только после кода.
 */
export type LoginOutcome =
  | ({ readonly mfaRequired: false } & AuthResult)
  | { readonly mfaRequired: true; readonly challengeToken: string };

@Injectable()
export class LoginUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenIssuer,
    private readonly users: UsersService,
    private readonly challenges: MfaChallengeTokens,
  ) {}

  async execute(input: LoginBody): Promise<Result<LoginOutcome>> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      return err(DomainError.validation('INVALID_EMAIL', 'Некорректный email'));
    }

    const credentials = await this.accounts.findCredentialsByEmail(email);

    // Для неизвестного email проверяем пустышку: время ответа не должно выдавать,
    // зарегистрирован ли адрес.
    const hash = credentials?.passwordHash ?? (await this.passwords.dummyHash());
    const passwordValid = await this.passwords.verify(hash, input.password);
    if (!credentials || !credentials.passwordHash || !passwordValid) {
      return err(DomainError.unauthorized('INVALID_CREDENTIALS', 'Неверный email или пароль'));
    }

    const account = credentials.account;
    if (account.status !== 'ACTIVE') {
      return err(DomainError.forbidden('ACCOUNT_BLOCKED', 'Аккаунт заблокирован'));
    }

    // Включённая 2FA: пароль верный, но сессия ещё не наша — ждём код из приложения.
    // `lastLoginAt` не двигаем: вход засчитывается только после второго фактора.
    if (account.mfaEnabled) {
      return ok({ mfaRequired: true, challengeToken: await this.challenges.issue(account.id) });
    }

    await this.accounts.touchLastLogin(account.id, new Date());

    const profile = await this.users.ensureProfile(account.id, defaultDisplayName(account.email));
    const user: AuthUser = { userId: account.id, email: account.email, roles: account.roles };
    const token = await this.tokens.issue(user);

    return ok({ mfaRequired: false, token, user, profile });
  }
}
