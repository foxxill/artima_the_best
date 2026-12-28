import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  assertShopAccess,
  canManageShop,
  canViewShop,
  INVITABLE_SHOP_ROLES,
  isInvitableShopRole,
  isShopAction,
  isShopRole,
  SHOP_ACTIONS,
  SHOP_PERMISSION_MATRIX,
  SHOP_ROLES,
  shopAccess,
  shopPermissions,
  type ShopAccess,
  type ShopRole,
} from './shop-permissions.js';

/**
 * Ожидания из PRODUCT_MAP §4.10 — независимая от кода таблица: тест ловит
 * случайное изменение матрицы, а не повторяет её.
 */
const EXPECTED: Readonly<Record<string, Readonly<Record<ShopRole, ShopAccess>>>> = {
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

describe('матрица прав команды бренда (PRODUCT_MAP §4.10)', () => {
  it('покрывает все пары роль × действие', () => {
    expect([...SHOP_ACTIONS].sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const action of SHOP_ACTIONS) {
      expect([...SHOP_ROLES].sort()).toEqual(Object.keys(SHOP_PERMISSION_MATRIX[action]).sort());
    }
  });

  for (const action of SHOP_ACTIONS) {
    for (const role of SHOP_ROLES) {
      const expected = EXPECTED[action]?.[role] ?? 'NONE';
      it(`${role} × ${action} → ${expected}`, () => {
        expect(shopAccess(role, action)).toBe(expected);
        expect(canViewShop(role, action)).toBe(expected !== 'NONE');
        expect(canManageShop(role, action)).toBe(expected === 'FULL');

        if (expected === 'NONE') {
          expect(() => assertShopAccess(role, action, 'READ')).toThrowError(DomainError);
          expect(() => assertShopAccess(role, action, 'FULL')).toThrowError(DomainError);
        } else if (expected === 'READ') {
          expect(() => assertShopAccess(role, action, 'READ')).not.toThrow();
          expect(() => assertShopAccess(role, action, 'FULL')).toThrowError(DomainError);
        } else {
          expect(() => assertShopAccess(role, action, 'READ')).not.toThrow();
          expect(() => assertShopAccess(role, action, 'FULL')).not.toThrow();
        }
      });
    }
  }

  it('отказ — 403 ROLE_REQUIRED с действием и ролью в details', () => {
    try {
      assertShopAccess('SHOP_VIEWER', 'TEAM', 'FULL');
      expect.unreachable('ожидалась ошибка доступа');
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      const domain = error as DomainError;
      expect(domain.code).toBe('ROLE_REQUIRED');
      expect(domain.httpStatus).toBe(403);
      expect(domain.meta).toEqual({ action: 'TEAM', role: 'SHOP_VIEWER', required: 'FULL' });
    }
  });

  it('карта прав роли содержит все действия', () => {
    const view = shopPermissions('SHOP_CATALOG');
    expect(Object.keys(view).sort()).toEqual([...SHOP_ACTIONS].sort());
    expect(view.CATALOG).toBe('FULL');
    expect(view.TEAM).toBe('NONE');
    expect(view.ORDERS).toBe('READ');
  });

  it('владелец может всё, наблюдатель — только чтение и аналитику', () => {
    for (const action of SHOP_ACTIONS) {
      expect(canManageShop('SHOP_OWNER', action)).toBe(true);
    }
    expect(canManageShop('SHOP_VIEWER', 'ANALYTICS')).toBe(true);
    expect(canManageShop('SHOP_VIEWER', 'CATALOG')).toBe(false);
    expect(canViewShop('SHOP_VIEWER', 'PAYOUTS')).toBe(false);
  });

  it('роль `SHOP_OWNER` нельзя выдать приглашением', () => {
    expect(INVITABLE_SHOP_ROLES).not.toContain('SHOP_OWNER');
    expect(isInvitableShopRole('SHOP_OWNER')).toBe(false);
    expect(isInvitableShopRole('SHOP_ADMIN')).toBe(true);
    expect(isShopRole('SHOP_OWNER')).toBe(true);
    expect(isShopRole('ADMIN')).toBe(false);
    expect(isShopAction('CATALOG')).toBe(true);
    expect(isShopAction('PAYOUTS_V2')).toBe(false);
  });
});
