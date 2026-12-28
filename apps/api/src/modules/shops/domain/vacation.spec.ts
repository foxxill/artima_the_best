import { describe, expect, it } from 'vitest';
import {
  assertLifecycleAllowed,
  assertShopAcceptsOrders,
  assertVacationPlan,
  describeShopVacation,
  isShopStorefrontVisible,
  shopAcceptsOrders,
  shopExtraLeadDays,
  shopShiftShipDate,
  vacationPurchaseBlock,
  vacationStatusFor,
  type VacationPlan,
} from './vacation.js';

const NOW = new Date('2026-06-01T00:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function at(offsetDays: number): Date {
  return new Date(NOW.getTime() + offsetDays * DAY_MS);
}

const EMPTY = {
  vacationFrom: null,
  vacationTo: null,
  vacationMode: null,
  vacationMessage: null,
  closeRequestedAt: null,
};

describe('isShopStorefrontVisible', () => {
  it('витрина открыта у активного, в отпуске и ограниченного бренда', () => {
    for (const status of ['ACTIVE', 'ON_VACATION', 'RESTRICTED'] as const) {
      expect(isShopStorefrontVisible({ status, isHidden: false })).toBe(true);
    }
  });

  it('приостановленный, черновик и скрытый бренд витрину не показывают', () => {
    expect(isShopStorefrontVisible({ status: 'SUSPENDED', isHidden: false })).toBe(false);
    expect(isShopStorefrontVisible({ status: 'DRAFT', isHidden: false })).toBe(false);
    expect(isShopStorefrontVisible({ status: 'ACTIVE', isHidden: true })).toBe(false);
    expect(isShopStorefrontVisible(null)).toBe(false);
  });
});

describe('describeShopVacation', () => {
  it('без окна отпуска — null', () => {
    expect(describeShopVacation(EMPTY, NOW)).toBeNull();
  });

  it('запланированный отпуск: state SCHEDULED, покупка не скрыта', () => {
    const view = describeShopVacation(
      { ...EMPTY, vacationFrom: at(3), vacationTo: at(10), vacationMode: 'HIDE_BUY' },
      NOW,
    );
    expect(view).toMatchObject({ state: 'SCHEDULED', mode: 'HIDE_BUY', hidesBuy: false });
  });

  it('активный отпуск HIDE_BUY скрывает покупку и отдаёт сообщение', () => {
    const view = describeShopVacation(
      {
        ...EMPTY,
        vacationFrom: at(-1),
        vacationTo: at(5),
        vacationMode: 'HIDE_BUY',
        vacationMessage: 'Вернёмся 6 июня',
      },
      NOW,
    );
    expect(view).toMatchObject({
      state: 'ACTIVE',
      hidesBuy: true,
      message: 'Вернёмся 6 июня',
    });
  });

  it('активный отпуск EXTEND_LEAD_TIME покупку не скрывает', () => {
    const view = describeShopVacation(
      { ...EMPTY, vacationFrom: at(-1), vacationTo: at(5), vacationMode: 'EXTEND_LEAD_TIME' },
      NOW,
    );
    expect(view).toMatchObject({ state: 'ACTIVE', hidesBuy: false });
  });

  it('закончившийся отпуск — null', () => {
    expect(
      describeShopVacation(
        { ...EMPTY, vacationFrom: at(-10), vacationTo: at(-1), vacationMode: 'HIDE_BUY' },
        NOW,
      ),
    ).toBeNull();
  });
});

describe('assertVacationPlan', () => {
  function plan(overrides: Partial<VacationPlan> = {}): VacationPlan {
    return { from: at(1), to: at(5), mode: 'HIDE_BUY', message: null, ...overrides };
  }

  it('корректное окно проходит', () => {
    expect(() => assertVacationPlan(plan(), NOW)).not.toThrow();
  });

  it('окно, начиная с текущего момента, допустимо', () => {
    expect(() => assertVacationPlan(plan({ from: NOW }), NOW)).not.toThrow();
  });

  it('окончание не позже начала — 422 VACATION_INVALID', () => {
    expect(() => assertVacationPlan(plan({ from: at(5), to: at(1) }), NOW)).toThrowError(
      expect.objectContaining({ code: 'VACATION_INVALID', httpStatus: 422 }),
    );
  });

  it('отпуск в прошлом — 422 VACATION_INVALID', () => {
    expect(() => assertVacationPlan(plan({ from: at(-5), to: at(-1) }), NOW)).toThrowError(
      expect.objectContaining({ code: 'VACATION_INVALID', httpStatus: 422 }),
    );
  });

  it('сообщение длиннее 300 символов — 422 VACATION_INVALID', () => {
    expect(() =>
      assertVacationPlan(plan({ message: 'а'.repeat(301) }), NOW),
    ).toThrowError(expect.objectContaining({ code: 'VACATION_INVALID', httpStatus: 422 }));
  });

  it('неизвестный режим — 422 VACATION_INVALID', () => {
    expect(() =>
      assertVacationPlan(plan({ mode: 'SOMETHING' as VacationPlan['mode'] }), NOW),
    ).toThrowError(expect.objectContaining({ code: 'VACATION_INVALID', httpStatus: 422 }));
  });
});

describe('vacationStatusFor', () => {
  it('начавшийся отпуск переводит бренд в ON_VACATION', () => {
    expect(vacationStatusFor({ from: NOW }, NOW)).toBe('ON_VACATION');
    expect(vacationStatusFor({ from: at(-1) }, NOW)).toBe('ON_VACATION');
  });

  it('запланированный отпуск оставляет статус ACTIVE', () => {
    expect(vacationStatusFor({ from: at(2) }, NOW)).toBe('ACTIVE');
  });
});
describe('vacationPurchaseBlock и shopAcceptsOrders', () => {
  it('активный отпуск HIDE_BUY блокирует покупку', () => {
    const shop = {
      ...EMPTY,
      vacationFrom: at(-1),
      vacationTo: at(5),
      vacationMode: 'HIDE_BUY' as const,
    };
    expect(vacationPurchaseBlock(shop, NOW)).toBe('SHOP_ON_VACATION');
    expect(shopAcceptsOrders({ ...shop, status: 'ON_VACATION', isHidden: false }, NOW)).toBe(false);
  });

  it('активный отпуск EXTEND_LEAD_TIME покупку не блокирует', () => {
    const shop = {
      ...EMPTY,
      vacationFrom: at(-1),
      vacationTo: at(5),
      vacationMode: 'EXTEND_LEAD_TIME' as const,
    };
    expect(vacationPurchaseBlock(shop, NOW)).toBeNull();
    expect(shopAcceptsOrders({ ...shop, status: 'ON_VACATION', isHidden: false }, NOW)).toBe(true);
  });

  it('запланированный HIDE_BUY продавать не мешает', () => {
    const shop = {
      ...EMPTY,
      vacationFrom: at(2),
      vacationTo: at(5),
      vacationMode: 'HIDE_BUY' as const,
    };
    expect(vacationPurchaseBlock(shop, NOW)).toBeNull();
  });

  it('запрос закрытия блокирует покупку раньше отпуска', () => {
    const shop = {
      ...EMPTY,
      vacationFrom: at(-1),
      vacationTo: at(5),
      vacationMode: 'HIDE_BUY' as const,
      closeRequestedAt: at(-1),
    };
    expect(vacationPurchaseBlock(shop, NOW)).toBe('SHOP_CLOSING');
  });

  it('приостановленный бренд заказов не принимает', () => {
    expect(shopAcceptsOrders({ ...EMPTY, status: 'SUSPENDED', isHidden: false }, NOW)).toBe(false);
  });
});

describe('assertShopAcceptsOrders', () => {
  it('отпуск HIDE_BUY — 409 SHOP_ON_VACATION с окном и сообщением', () => {
    const shop = {
      id: 'shop-1',
      ...EMPTY,
      vacationFrom: at(-1),
      vacationTo: at(5),
      vacationMode: 'HIDE_BUY' as const,
      vacationMessage: 'Вернёмся 6 июня',
    };
    expect(() => assertShopAcceptsOrders(shop, NOW)).toThrowError(
      expect.objectContaining({
        code: 'SHOP_ON_VACATION',
        httpStatus: 409,
        meta: expect.objectContaining({
          shopId: 'shop-1',
          vacationFrom: at(-1),
          vacationTo: at(5),
          message: 'Вернёмся 6 июня',
        }),
      }),
    );
  });

  it('запрос закрытия — 409 SHOP_CLOSING', () => {
    const shop = { id: 'shop-1', ...EMPTY, closeRequestedAt: at(-1) };
    expect(() => assertShopAcceptsOrders(shop, NOW)).toThrowError(
      expect.objectContaining({ code: 'SHOP_CLOSING', httpStatus: 409 }),
    );
  });

  it('бренд принимает заказы — ошибки нет', () => {
    const shop = {
      id: 'shop-1',
      ...EMPTY,
      vacationFrom: at(-1),
      vacationTo: at(5),
      vacationMode: 'EXTEND_LEAD_TIME' as const,
    };
    expect(() => assertShopAcceptsOrders(shop, NOW)).not.toThrow();
  });
});

describe('сдвиг сроков бренда', () => {
  const shop = {
    vacationFrom: at(2),
    vacationTo: at(9),
    vacationMode: 'EXTEND_LEAD_TIME' as const,
  };

  it('расчётная дата отправки сдвигается на отпуск', () => {
    expect(shopShiftShipDate(shop, at(5), NOW)).toEqual(at(12));
    expect(shopShiftShipDate(shop, at(1), NOW)).toEqual(at(1));
  });

  it('срок изготовления удлиняется на дни отпуска', () => {
    expect(shopExtraLeadDays(shop, at(5), NOW)).toBe(7);
    expect(shopExtraLeadDays(shop, at(1), NOW)).toBe(0);
  });
});

describe('assertLifecycleAllowed', () => {
  it('отпуск и закрытие доступны активному бренду и бренду в отпуске', () => {
    expect(() => assertLifecycleAllowed({ status: 'ACTIVE' }, 'VACATION_SET')).not.toThrow();
    expect(() => assertLifecycleAllowed({ status: 'ON_VACATION' }, 'CLOSE_REQUEST')).not.toThrow();
  });

  it('приостановленному и закрытому бренду — 412 INVALID_STATUS_TRANSITION', () => {
    for (const status of ['SUSPENDED', 'CLOSED', 'DRAFT'] as const) {
      expect(() => assertLifecycleAllowed({ status }, 'VACATION_SET')).toThrowError(
        expect.objectContaining({ code: 'INVALID_STATUS_TRANSITION', httpStatus: 412 }),
      );
    }
  });
});