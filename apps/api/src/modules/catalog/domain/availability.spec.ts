import { describe, expect, it } from 'vitest';
import {
  assertAvailability,
  assertSingleUnitQty,
  describeAvailability,
  type AvailabilityFields,
  type AvailabilityVariant,
} from './availability.js';

const NOW = new Date('2026-03-01T00:00:00.000Z');

function fields(partial: Partial<AvailabilityFields> = {}): AvailabilityFields {
  return {
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    preorderShipDate: null,
    editionSize: null,
    editionNumber: null,
    ...partial,
  };
}

function variant(stockQty: number | null, reservedQty = 0, isActive = true): AvailabilityVariant {
  return { stockQty, reservedQty, isActive };
}

function codeOf(run: () => void): string | undefined {
  try {
    run();
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

describe('assertAvailability', () => {
  it('IN_STOCK не принимает сроки и тираж', () => {
    expect(() => assertAvailability(fields(), NOW)).not.toThrow();
    expect(
      codeOf(() => assertAvailability(fields({ productionDaysMin: 3, productionDaysMax: 5 }), NOW)),
    ).toBe('AVAILABILITY_INVALID');
    expect(codeOf(() => assertAvailability(fields({ editionSize: 10 }), NOW))).toBe(
      'AVAILABILITY_INVALID',
    );
  });

  it('MADE_TO_ORDER требует корректный диапазон дней', () => {
    expect(
      codeOf(() => assertAvailability(fields({ availabilityMode: 'MADE_TO_ORDER' }), NOW)),
    ).toBe('AVAILABILITY_INCOMPLETE');
    expect(
      codeOf(() =>
        assertAvailability(
          fields({ availabilityMode: 'MADE_TO_ORDER', productionDaysMin: 7 }),
          NOW,
        ),
      ),
    ).toBe('AVAILABILITY_INCOMPLETE');
    expect(
      codeOf(() =>
        assertAvailability(
          fields({
            availabilityMode: 'MADE_TO_ORDER',
            productionDaysMin: 7,
            productionDaysMax: 5,
          }),
          NOW,
        ),
      ),
    ).toBe('AVAILABILITY_INVALID');
    expect(
      codeOf(() =>
        assertAvailability(
          fields({
            availabilityMode: 'MADE_TO_ORDER',
            productionDaysMin: 5,
            productionDaysMax: 400,
          }),
          NOW,
        ),
      ),
    ).toBe('AVAILABILITY_INVALID');
    expect(() =>
      assertAvailability(
        fields({ availabilityMode: 'MADE_TO_ORDER', productionDaysMin: 5, productionDaysMax: 7 }),
        NOW,
      ),
    ).not.toThrow();
  });

  it('PREORDER требует дату отправки в будущем', () => {
    expect(
      codeOf(() => assertAvailability(fields({ availabilityMode: 'PREORDER' }), NOW)),
    ).toBe('AVAILABILITY_INCOMPLETE');
    expect(
      codeOf(() =>
        assertAvailability(
          fields({ availabilityMode: 'PREORDER', preorderShipDate: new Date('2026-02-01') }),
          NOW,
        ),
      ),
    ).toBe('AVAILABILITY_INVALID');
    expect(() =>
      assertAvailability(
        fields({ availabilityMode: 'PREORDER', preorderShipDate: new Date('2026-04-15') }),
        NOW,
      ),
    ).not.toThrow();
  });

  it('ONE_OF_A_KIND: остаток активных вариантов не больше одной штуки и без безлимита', () => {
    const mode = fields({ availabilityMode: 'ONE_OF_A_KIND' });
    expect(() => assertAvailability(mode, NOW, [variant(1), variant(0)])).not.toThrow();
    expect(codeOf(() => assertAvailability(mode, NOW, [variant(2)]))).toBe('INVALID_QTY');
    expect(codeOf(() => assertAvailability(mode, NOW, [variant(null)]))).toBe('INVALID_QTY');
    expect(() => assertAvailability(mode, NOW, [variant(1), variant(5, 0, false)])).not.toThrow();
  });

  it('LIMITED_EDITION: тираж задан, номер не больше тиража', () => {
    expect(
      codeOf(() => assertAvailability(fields({ availabilityMode: 'LIMITED_EDITION' }), NOW)),
    ).toBe('AVAILABILITY_INCOMPLETE');
    expect(
      codeOf(() =>
        assertAvailability(
          fields({ availabilityMode: 'LIMITED_EDITION', editionSize: 5, editionNumber: 6 }),
          NOW,
        ),
      ),
    ).toBe('EDITION_INVALID');
    expect(
      codeOf(() =>
        assertAvailability(fields({ availabilityMode: 'LIMITED_EDITION', editionNumber: 2 }), NOW),
      ),
    ).toBe('EDITION_INVALID');
    expect(() =>
      assertAvailability(
        fields({ availabilityMode: 'LIMITED_EDITION', editionSize: 5, editionNumber: 2 }),
        NOW,
      ),
    ).not.toThrow();
  });
});

describe('describeAvailability', () => {
  it('IN_STOCK: остаток, покупка и отсутствие бейджа', () => {
    const view = describeAvailability({ ...fields(), variants: [variant(3, 1)] }, NOW);

    expect(view).toMatchObject({
      mode: 'IN_STOCK',
      canBuyNow: true,
      stockLeft: 2,
      shipDate: null,
      editionLeft: null,
      label: 'В наличии · осталось 2',
      badge: null,
    });

    const soldOut = describeAvailability({ ...fields(), variants: [variant(0)] }, NOW);
    expect(soldOut.canBuyNow).toBe(false);
    expect(soldOut.label).toBe('Нет в наличии');
  });

  it('MADE_TO_ORDER: безлимит, срок и дата отправки от максимума', () => {
    const view = describeAvailability(
      {
        ...fields({
          availabilityMode: 'MADE_TO_ORDER',
          productionDaysMin: 5,
          productionDaysMax: 7,
        }),
        variants: [variant(null)],
      },
      NOW,
    );

    expect(view.canBuyNow).toBe(true);
    expect(view.stockLeft).toBeNull();
    expect(view.label).toBe('Под заказ · 5–7 дн.');
    expect(view.badge).toBe('под заказ');
    expect(view.shipDate?.toISOString()).toBe('2026-03-08T00:00:00.000Z');
  });

  it('PREORDER: покупка разрешена до даты отправки', () => {
    const view = describeAvailability(
      {
        ...fields({
          availabilityMode: 'PREORDER',
          preorderShipDate: new Date('2026-04-15T00:00:00.000Z'),
        }),
        variants: [variant(null)],
      },
      NOW,
    );

    expect(view.canBuyNow).toBe(true);
    expect(view.label).toContain('отправка 15.04.2026');
    expect(view.badge).toBe('предзаказ');
  });

  it('ONE_OF_A_KIND: единственный экземпляр и «продано»', () => {
    const mode = fields({ availabilityMode: 'ONE_OF_A_KIND' });
    const available = describeAvailability({ ...mode, variants: [variant(1)] }, NOW);
    expect(available.label).toBe('Единственный экземпляр');
    expect(available.badge).toBe('1 из 1');

    const sold = describeAvailability({ ...mode, variants: [variant(0)] }, NOW);
    expect(sold.canBuyNow).toBe(false);
    expect(sold.label).toBe('Продано');
  });

  it('LIMITED_EDITION: номер из тиража и остаток экземпляров', () => {
    const view = describeAvailability(
      {
        ...fields({ availabilityMode: 'LIMITED_EDITION', editionSize: 10, editionNumber: 3 }),
        variants: [variant(7)],
      },
      NOW,
    );

    expect(view.editionLeft).toBe(7);
    expect(view.label).toBe('Тираж: 3 из 10');
    expect(view.badge).toBe('тираж');
  });
});

describe('assertSingleUnitQty', () => {
  it('запрещает больше одной штуки только для единственного экземпляра', () => {
    expect(() => assertSingleUnitQty('ONE_OF_A_KIND', 1)).not.toThrow();
    expect(() => assertSingleUnitQty('IN_STOCK', 5)).not.toThrow();
    expect(codeOf(() => assertSingleUnitQty('ONE_OF_A_KIND', 2))).toBe('INVALID_QTY');
  });
});
