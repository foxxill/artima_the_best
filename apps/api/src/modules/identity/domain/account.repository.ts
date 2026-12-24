import type { Account, Role, StaffRole } from './account.entity.js';

export interface CreateAccountInput {
  readonly email: string;
  readonly passwordHash: string;
  readonly role: Role;
  readonly lastLoginAt: Date;
}

export interface AccountCredentials {
  readonly account: Account;
  readonly passwordHash: string | null;
}

export abstract class AccountRepository {
  abstract findByEmail(email: string): Promise<Account | null>;
  abstract findById(id: string): Promise<Account | null>;

  /** Пароль читается только при входе: остальному коду хеш не нужен. */
  abstract findCredentialsByEmail(email: string): Promise<AccountCredentials | null>;

  /** Аккаунт и первая роль — одной транзакцией: аккаунта без ролей существовать не должно. */
  abstract createWithRole(input: CreateAccountInput): Promise<Account>;

  /** Идемпотентно: повторная выдача роли не меняет `grantedAt`. */
  abstract grantRole(accountId: string, role: Role): Promise<void>;

  abstract touchLastLogin(accountId: string, at: Date): Promise<void>;

  /** Аккаунты с хотя бы одной staff-ролью: `roles` — только staff-роли, сортировка по email. */
  abstract listStaff(): Promise<Account[]>;

  /**
   * Заменяет staff-роли аккаунта на `roles` и пишет `RoleChangeEvent` в той же транзакции.
   * `BUYER`/`SELLER` не трогаются; пустой набор допустим.
   */
  abstract setStaffRoles(
    accountId: string,
    roles: readonly StaffRole[],
    actorUserId: string,
  ): Promise<Account>;
}
