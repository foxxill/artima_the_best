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

/** Целевые статусы админской блокировки: `DELETED` не реактивируется (этап 5 «Демо v2»). */
export const ADMIN_ACCOUNT_STATUSES = ['ACTIVE', 'BLOCKED'] as const;

export type AdminAccountStatus = (typeof ADMIN_ACCOUNT_STATUSES)[number];

/** Публичная проекция аккаунта: хеш пароля живёт отдельно в `AccountCredentials`. */
export interface Account {
  readonly id: string;
  readonly email: string;
  readonly status: AccountStatus;
  readonly roles: readonly Role[];
  readonly lastLoginAt: Date | null;
  /** 2FA подтверждена кодом (`totpEnabledAt` заполнен) — этап 3.5. */
  readonly mfaEnabled: boolean;
  /** Момент, когда аккаунту вменено требование 2FA по роли (`D-16`). */
  readonly mfaRequiredAt: Date | null;
}

/** Состояние 2FA глазами входа: секрет (шифртекст), флаг включения и остаток кодов. */
export interface AccountMfaState {
  readonly enabled: boolean;
  readonly secretEnc: string | null;
  readonly enabledAt: Date | null;
  readonly recoveryCodesLeft: number;
}

/** Аккаунт в админке: дополнительно дата регистрации для списка и карточки. */
export interface AdminAccount extends Account {
  readonly createdAt: Date;
}

/** Keyset-позиция списка аккаунтов: порядок `createdAt DESC, id DESC`. */
export interface AccountCursor {
  readonly createdAt: Date;
  readonly id: string;
}

export interface AdminAccountListQuery {
  /** Подстрока email, регистронезависимо. */
  readonly q?: string;
  readonly status?: AccountStatus;
  readonly role?: Role;
  readonly cursor?: AccountCursor;
  readonly limit: number;
}
