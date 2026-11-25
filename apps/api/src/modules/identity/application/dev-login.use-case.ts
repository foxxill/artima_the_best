import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import type { Profile } from '../../users/index.js';
import { UsersService } from '../../users/index.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { AuthUser } from '../domain/auth-user.js';
import { isValidEmail, normalizeEmail } from '../domain/email.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';

export interface DevLoginResult {
  readonly token: string;
  readonly user: AuthUser;
  readonly profile: Profile;
}

/** `anna.petrova@example.com` → `anna.petrova`. */
export function defaultDisplayName(email: string): string {
  const localPart = email.split('@')[0] ?? '';
  return localPart.length > 0 ? localPart : 'Покупатель';
}

@Injectable()
export class DevLoginUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly tokens: TokenIssuer,
    private readonly users: UsersService,
  ) {}

  async execute(rawEmail: string): Promise<Result<DevLoginResult>> {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) {
      return err(DomainError.validation('INVALID_EMAIL', 'Некорректный email'));
    }

    const now = new Date();
    let account = await this.accounts.findByEmail(email);
    account ??= await this.accounts.createWithRole({ email, role: 'BUYER', lastLoginAt: now });

    if (account.status !== 'ACTIVE') {
      return err(DomainError.forbidden('ACCOUNT_BLOCKED', 'Аккаунт заблокирован'));
    }

    await this.accounts.touchLastLogin(account.id, now);

    // Профиль создаётся при первом входе и дочитывается при повторном: вход идемпотентен.
    const profile = await this.users.ensureProfile(account.id, defaultDisplayName(email));
    const user: AuthUser = { userId: account.id, email: account.email, roles: account.roles };
    const token = await this.tokens.issue(user);

    return ok({ token, user, profile });
  }
}
