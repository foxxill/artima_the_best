import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

/**
 * Матрица прав команды бренда (этап 3.4, PRODUCT_MAP §4.10). Один источник правды
 * для API и подсказок UI: `GET /api/studio/access` отдаёт её же.
 *
 * Владелец (`SHOP_OWNER`) — это `Shop.ownerUserId`, он один и не удаляется; остальные
 * роли выдаются приглашением. Уровни: `FULL` — действие и чтение, `READ` — только
 * чтение, `NONE` — доступа нет.
 */
export const SHOP_ROLES = [
  'SHOP_OWNER',
  'SHOP_ADMIN',
  'SHOP_CATALOG',
  'SHOP_ORDERS',
  'SHOP_FINANCE',
  'SHOP_VIEWER',
] as const;

export type ShopRole = (typeof SHOP_ROLES)[number];

/** Роли, которые можно выдать приглашением: владельцем стать нельзя. */
export const INVITABLE_SHOP_ROLES = [
  'SHOP_ADMIN',
  'SHOP_CATALOG',
  'SHOP_ORDERS',
  'SHOP_FINANCE',
  'SHOP_VIEWER',
] as const;

export type InvitableShopRole = (typeof INVITABLE_SHOP_ROLES)[number];

/** Действия кабинета бренда: строки матрицы PRODUCT_MAP §4.10. */
export const SHOP_ACTIONS = [
  'BRAND_SPACE',
  'CATALOG',
  'ORDERS',
  'RETURNS',
  'PAYOUTS',
  'REQUISITES',
  'ANALYTICS',
  'TEAM',
  'AGREEMENT',
] as const;

export type ShopAction = (typeof SHOP_ACTIONS)[number];

export const SHOP_ACCESS_LEVELS = ['FULL', 'READ', 'NONE'] as const;

export type ShopAccess = (typeof SHOP_ACCESS_LEVELS)[number];

/** Подписи ролей: нужны в письме-приглашении и в ответах API. */
export const SHOP_ROLE_LABELS: Readonly<Record<ShopRole, string>> = {
  SHOP_OWNER: 'Владелец',
  SHOP_ADMIN: 'Администратор',
  SHOP_CATALOG: 'Каталог',
  SHOP_ORDERS: 'Заказы',
  SHOP_FINANCE: 'Финансы',
  SHOP_VIEWER: 'Наблюдатель',
};

/**
 * Матрица «роль × действие» (PRODUCT_MAP §4.10). Реквизиты выплат меняет только
 * владелец, договор и закрытие бренда — тоже только он; команду ведут владелец и
 * администратор (владельца администратор не трогает — правило сервиса).
 */
export const SHOP_PERMISSION_MATRIX: Readonly<
  Record<ShopAction, Readonly<Record<ShopRole, ShopAccess>>>
> = {
  BRAND_SPACE: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'FULL',
    SHOP_CATALOG: 'NONE',
    SHOP_ORDERS: 'NONE',
    SHOP_FINANCE: 'NONE',
    SHOP_VIEWER: 'READ',
  },
  CATALOG: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'FULL',
    SHOP_CATALOG: 'FULL',
    SHOP_ORDERS: 'READ',
    SHOP_FINANCE: 'NONE',
    SHOP_VIEWER: 'READ',
  },
  ORDERS: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'FULL',
    SHOP_CATALOG: 'READ',
    SHOP_ORDERS: 'FULL',
    SHOP_FINANCE: 'READ',
    SHOP_VIEWER: 'READ',
  },
  RETURNS: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'FULL',
    SHOP_CATALOG: 'NONE',
    SHOP_ORDERS: 'FULL',
    SHOP_FINANCE: 'READ',
    SHOP_VIEWER: 'READ',
  },
  PAYOUTS: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'READ',
    SHOP_CATALOG: 'NONE',
    SHOP_ORDERS: 'NONE',
    SHOP_FINANCE: 'FULL',
    SHOP_VIEWER: 'NONE',
  },
  REQUISITES: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'NONE',
    SHOP_CATALOG: 'NONE',
    SHOP_ORDERS: 'NONE',
    SHOP_FINANCE: 'NONE',
    SHOP_VIEWER: 'NONE',
  },
  ANALYTICS: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'FULL',
    SHOP_CATALOG: 'FULL',
    SHOP_ORDERS: 'FULL',
    SHOP_FINANCE: 'FULL',
    SHOP_VIEWER: 'FULL',
  },
  TEAM: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'FULL',
    SHOP_CATALOG: 'NONE',
    SHOP_ORDERS: 'NONE',
    SHOP_FINANCE: 'NONE',
    SHOP_VIEWER: 'NONE',
  },
  AGREEMENT: {
    SHOP_OWNER: 'FULL',
    SHOP_ADMIN: 'NONE',
    SHOP_CATALOG: 'NONE',
    SHOP_ORDERS: 'NONE',
    SHOP_FINANCE: 'NONE',
    SHOP_VIEWER: 'NONE',
  },
};

export function isShopRole(value: unknown): value is ShopRole {
  return typeof value === 'string' && (SHOP_ROLES as readonly string[]).includes(value);
}

export function isInvitableShopRole(value: unknown): value is InvitableShopRole {
  return typeof value === 'string' && (INVITABLE_SHOP_ROLES as readonly string[]).includes(value);
}

export function isShopAction(value: unknown): value is ShopAction {
  return typeof value === 'string' && (SHOP_ACTIONS as readonly string[]).includes(value);
}

/** Уровень доступа роли к действию: `NONE` для неизвестной пары. */
export function shopAccess(role: ShopRole, action: ShopAction): ShopAccess {
  return SHOP_PERMISSION_MATRIX[action][role] ?? 'NONE';
}

/** Чтение разрешено и полным, и read-only доступом. */
export function canViewShop(role: ShopRole, action: ShopAction): boolean {
  return shopAccess(role, action) !== 'NONE';
}

/** Изменение требует полного доступа. */
export function canManageShop(role: ShopRole, action: ShopAction): boolean {
  return shopAccess(role, action) === 'FULL';
}

/** Полная карта прав роли: её отдаёт `GET /api/studio/access` для скрытия разделов в UI. */
export function shopPermissions(role: ShopRole): Readonly<Record<ShopAction, ShopAccess>> {
  const view = {} as Record<ShopAction, ShopAccess>;
  for (const action of SHOP_ACTIONS) {
    view[action] = shopAccess(role, action);
  }
  return view;
}

/**
 * Проверка права на действие: `403 ROLE_REQUIRED` с `details.action` и `details.role`.
 * Уровень `READ` пропускает и `FULL`, `FULL` требует полного доступа.
 */
export function assertShopAccess(role: ShopRole, action: ShopAction, level: 'FULL' | 'READ'): void {
  const access = shopAccess(role, action);
  const allowed = level === 'READ' ? access !== 'NONE' : access === 'FULL';
  if (!allowed) {
    throw DomainError.forbidden('ROLE_REQUIRED', 'Недостаточно прав в команде бренда', {
      action,
      role,
      required: level,
    });
  }
}
