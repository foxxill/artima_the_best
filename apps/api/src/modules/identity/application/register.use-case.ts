import { Injectable } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { UsersService } from '../../users/index.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { Account } from '../domain/account.entity.js';
import type { AuthUser } from '../domain/auth-user.js';
import { defaultDisplayName } from '../domain/display-name.js';
import { isValidEmail, normalizeEmail } from '../domain/email.js';
import { PasswordHasher } from '../domain/ports/password-hasher.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';
import type { AuthResult } from './auth-result.js';
import type { RegisterBody } from './dto/register.dto.js';

@Injectable()
export class RegisterUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenIssuer,
    private readonly users: UsersService,
  ) {}

  async execute(input: RegisterBody): Promise<Result<AuthResult>> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      return err(DomainError.validation('INVALID_EMAIL', 'Некорректный email'));
    }

    // Ранняя проверка даёт понятную ошибку; гонку двух регистраций ловит unique-индекс.
    if (await this.accounts.findByEmail(email)) {
      return err(DomainError.conflict('EMAIL_TAKEN', 'Аккаунт с таким email уже существует'));
    }

    const passwordHash = await this.passwords.hash(input.password);
    const now = new Date();
    let account: Account;
    try {
      account = await this.accounts.createWithRole({
        email,
        passwordHash,
        role: 'BUYER',
        lastLoginAt: now,
      });
    } catch (error) {
      if (isDomainError(error) && error.code === 'EMAIL_TAKEN') {
        return err(error);
      }
      throw error;
    }

    const profile = await this.users.ensureProfile(account.id, defaultDisplayName(email));
    const user: AuthUser = { userId: account.id, email: account.email, roles: account.roles };
    const token = await this.tokens.issue(user);

    return ok({ token, user, profile });
  }
}
