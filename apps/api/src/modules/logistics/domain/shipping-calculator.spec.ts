import { describe, expect, it } from 'vitest';
import {
  calculateTax,
  deliveryDays,
  pickDefaultQuote,
  quoteShippingMethod,
  quoteShippingProfile,
} from './shipping-calculator.js';
import type {
  ShippingMethodRecord,
  ShippingProfileRecord,
  TaxRuleRecord,
} from './shipping.entity.js';

function method(overrides: Partial<ShippingMethodRecord> = {}): ShippingMethodRecord {
  return {
    id: 'method-1',
    profileId: 'profile-1',
    code: 'courier',
    name: 'Курьер',
    kind: 'COURIER',
    tariffKind: 'FIX',
    tariffMinor: 50_000,
    freeFromMinor: null,
    minDays: 2,
    maxDays: 5,
    zones: [],
    isActive: true,
    position: 0,
    ...overrides,
  };
}

function profile(overrides: Partial<ShippingProfileRecord> = {}): ShippingProfileRecord {
  return {
    id: 'profile-1',
    shopId: 'shop-1',
    handlingDays: 1,
    freeFromMinor: null,
    minOrderMinor: null,
    isActive: true,
    methods: [method()],
    ...overrides,
  };
}

const input = { itemsTotalMinor: 100_000, itemCount: 2, weightKg: 1.5, region: 'Москва' };

describe('Расчёт доставки (этап 6.2)', () => {
  it('FIX — фиксированная цена за заказ', () => {
    const quote = quoteShippingMethod(method({ tariffKind: 'FIX', tariffMinor: 30_000 }), profile(), input);
    expect(quote.priceMinor).toBe(30_000);
    expect(quote.available).toBe(true);
  });

  it('PER_ITEM — цена за позицию', () => {
    const quote = quoteShippingMethod(
      method({ tariffKind: 'PER_ITEM', tariffMinor: 10_000 }),
      profile(),
      input,
    );
    expect(quote.priceMinor).toBe(20_000);
  });

  it('WEIGHT — цена за килограмм с округлением вверх', () => {
    const quote = quoteShippingMethod(
      method({ tariffKind: 'WEIGHT', tariffMinor: 15_000 }),
      profile(),
      input,
    );
    expect(quote.priceMinor).toBe(30_000);
  });

  it('FREE_FROM — бесплатно от порога метода', () => {
    const free = quoteShippingMethod(
      method({ tariffKind: 'FREE_FROM', tariffMinor: 0, freeFromMinor: 50_000 }),
      profile(),
      input,
    );
    expect(free.priceMinor).toBe(0);

    const paid = quoteShippingMethod(
      method({ tariffKind: 'FREE_FROM', tariffMinor: 0, freeFromMinor: 200_000 }),
      profile(),
      input,
    );
    expect(paid.priceMinor).toBe(0);
  });

  it('порог профиля обнуляет цену любого тарифа', () => {
    const quote = quoteShippingMethod(
      method({ tariffKind: 'FIX', tariffMinor: 50_000 }),
      profile({ freeFromMinor: 90_000 }),
      input,
    );
    expect(quote.priceMinor).toBe(0);
  });

  it('регион вне зоны — метод недоступен', () => {
    const quote = quoteShippingMethod(
      method({ zones: ['Санкт-Петербург'] }),
      profile(),
      input,
    );
    expect(quote.available).toBe(false);
    expect(quote.reason).toBe('DELIVERY_NOT_AVAILABLE');
  });

  it('самовывоз бесплатный и не зависит от региона', () => {
    const quote = quoteShippingMethod(
      method({ kind: 'PICKUP', tariffKind: 'FIX', tariffMinor: 50_000, zones: ['Казань'] }),
      profile(),
      input,
    );
    expect(quote.isPickup).toBe(true);
    expect(quote.priceMinor).toBe(0);
    expect(quote.available).toBe(true);
  });

  it('методы сортируются по позиции, по умолчанию — первый доступный', () => {
    const quotes = quoteShippingProfile(
      profile({
        methods: [
          method({ id: 'b', position: 1, zones: ['Казань'] }),
          method({ id: 'a', position: 0 }),
        ],
      }),
      input,
    );
    expect(quotes.map((quote) => quote.methodId)).toEqual(['a', 'b']);
    expect(pickDefaultQuote(quotes)?.methodId).toBe('a');
  });

  it('срок доставки складывает обработку бренда и транзит', () => {
    expect(deliveryDays({ handlingDays: 2 }, { minDays: 3, maxDays: 7 })).toEqual({
      minDays: 5,
      maxDays: 9,
    });
  });
});

describe('Налог по правилу (D-01)', () => {
  const rule: TaxRuleRecord = {
    id: 'rule-1',
    code: 'VAT_20',
    name: 'НДС 20 %',
    rateBps: 2000,
    isIncluded: true,
    isActive: true,
  };

  it('включённый в цену налог выделяется из суммы', () => {
    expect(calculateTax(120_000, rule).taxMinor).toBe(20_000);
  });

  it('налог сверху добавляется к сумме', () => {
    expect(calculateTax(100_000, { ...rule, isIncluded: false }).taxMinor).toBe(20_000);
  });

  it('нулевая ставка — нулевой налог', () => {
    expect(calculateTax(100_000, { ...rule, rateBps: 0 }).taxMinor).toBe(0);
  });
});
