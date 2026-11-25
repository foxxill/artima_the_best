export const ROLES = ['BUYER', 'SELLER', 'ADMIN'] as const;

export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export const ACCOUNT_STATUSES = ['ACTIVE', 'BLOCKED', 'DELETED'] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** Аккаунт без `passwordHash`: колонка появится вместе с настоящим входом (MVP §6.1). */
export interface Account {
  readonly id: string;
  readonly email: string;
  readonly status: AccountStatus;
  readonly roles: readonly Role[];
  readonly lastLoginAt: Date | null;
}
