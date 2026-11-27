import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { UsersService } from '../../users/index.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { AuthUser } from '../domain/auth-user.js';
import { defaultDisplayName } from '../domain/display-name.js';
import { isValidEmail, normalizeEmail } from '../domain/email.js';
import { PasswordHasher } from '../domain/ports/password-hasher.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';
import type { AuthResult } from './auth-result.js';
import type { LoginBody } from './dto/login.dto.js';

@Injectable()
export class LoginUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenIssuer,
    private readonly users: UsersService,
  ) {}

  async execute(input: LoginBody): Promise<Result<AuthResult>> {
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

    await this.accounts.touchLastLogin(account.id, new Date());

    const profile = await this.users.ensureProfile(account.id, defaultDisplayName(account.email));
    const user: AuthUser = { userId: account.id, email: account.email, roles: account.roles };
    const token = await this.tokens.issue(user);

    return ok({ token, user, profile });
  }
}
