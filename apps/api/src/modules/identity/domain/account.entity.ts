export const ROLES = ['BUYER', 'SELLER', 'ADMIN', 'MODERATOR', 'EDITOR'] as const;

export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** Роли команды: доступ в админку. Выдаются через `PUT /admin/staff` или `npm run staff:grant`. */
export const STAFF_ROLES = ['ADMIN', 'MODERATOR', 'EDITOR'] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value);
}

export const ACCOUNT_STATUSES = ['ACTIVE', 'BLOCKED', 'DELETED'] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** Публичная проекция аккаунта: хеш пароля живёт отдельно в `AccountCredentials`. */
export interface Account {
  readonly id: string;
  readonly email: string;
  readonly status: AccountStatus;
  readonly roles: readonly Role[];
  readonly lastLoginAt: Date | null;
}
