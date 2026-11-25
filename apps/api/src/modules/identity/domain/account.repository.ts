import type { Account, Role } from './account.entity.js';

export interface CreateAccountInput {
  readonly email: string;
  readonly role: Role;
  readonly lastLoginAt: Date;
}

export abstract class AccountRepository {
  abstract findByEmail(email: string): Promise<Account | null>;
  abstract findById(id: string): Promise<Account | null>;

  /** Аккаунт и первая роль — одной транзакцией: аккаунта без ролей существовать не должно. */
  abstract createWithRole(input: CreateAccountInput): Promise<Account>;

  /** Идемпотентно: повторная выдача роли не меняет `grantedAt`. */
  abstract grantRole(accountId: string, role: Role): Promise<void>;

  abstract touchLastLogin(accountId: string, at: Date): Promise<void>;
}
