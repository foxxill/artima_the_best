import { describe, expect, it } from 'vitest';
import type { SellerProduct } from '../../api/types';
import {
  AVAILABILITY_MODE_LABELS,
  emptyAvailabilityForm,
  listingAvailabilityBadge,
  toAvailabilityForm,
  validateAvailabilityForm,
  type AvailabilityFormValues,
} from './availability';

const NOW = new Date('2026-03-01T00:00:00.000Z');

function form(partial: Partial<AvailabilityFormValues> = {}): AvailabilityFormValues {
  return { ...emptyAvailabilityForm(), ...partial };
}

describe('listingAvailabilityBadge', () => {
  it('показывает режим и срок для изготовления на заказ', () => {
    expect(
      listingAvailabilityBadge({
        availabilityMode: 'MADE_TO_ORDER',
        productionDaysMin: 5,
        productionDaysMax: 7,
      }),
    ).toBe('под заказ 5–7 дн.');
    expect(
      listingAvailabilityBadge({
        availabilityMode: 'MADE_TO_ORDER',
        productionDaysMin: 5,
        productionDaysMax: 5,
      }),
    ).toBe('под заказ 5 дн.');
  });

  it('остальные режимы и их отсутствие', () => {
    expect(listingAvailabilityBadge({ availabilityMode: 'PREORDER' })).toBe('предзаказ');
    expect(listingAvailabilityBadge({ availabilityMode: 'ONE_OF_A_KIND' })).toBe('1 из 1');
    expect(listingAvailabilityBadge({ availabilityMode: 'LIMITED_EDITION' })).toBe('тираж');
    expect(listingAvailabilityBadge({ availabilityMode: 'IN_STOCK' })).toBeNull();
    expect(listingAvailabilityBadge({})).toBeNull();
  });

  it('подписи режимов есть для всех пяти значений', () => {
    expect(Object.keys(AVAILABILITY_MODE_LABELS)).toHaveLength(5);
    expect(AVAILABILITY_MODE_LABELS.MADE_TO_ORDER).toBe('Изготовление на заказ');
  });
});

describe('validateAvailabilityForm', () => {
  it('IN_STOCK отправляет пустые поля режима', () => {
    const result = validateAvailabilityForm(form(), NOW);

    expect(result.error).toBeNull();
    expect(result.payload).toEqual({
      availabilityMode: 'IN_STOCK',
      productionDaysMin: null,
      productionDaysMax: null,
      preorderShipDate: null,
      editionSize: null,
      editionNumber: null,
    });
  });

  it('MADE_TO_ORDER требует оба дня и проверяет порядок', () => {
    expect(
      validateAvailabilityForm(form({ availabilityMode: 'MADE_TO_ORDER' }), NOW).error,
    ).toContain('минимум и максимум');

    const bad = validateAvailabilityForm(
      form({ availabilityMode: 'MADE_TO_ORDER', productionDaysMin: '7', productionDaysMax: '5' }),
      NOW,
    );
    expect(bad.error).toContain('минимум не больше максимума');

    const ok = validateAvailabilityForm(
      form({ availabilityMode: 'MADE_TO_ORDER', productionDaysMin: '5', productionDaysMax: '7' }),
      NOW,
    );
    expect(ok.error).toBeNull();
    expect(ok.payload).toMatchObject({ productionDaysMin: 5, productionDaysMax: 7 });
  });

  it('PREORDER требует дату в будущем', () => {
    expect(
      validateAvailabilityForm(form({ availabilityMode: 'PREORDER' }), NOW).error,
    ).toContain('укажите дату');

    expect(
      validateAvailabilityForm(
        form({ availabilityMode: 'PREORDER', preorderShipDate: '2026-02-01' }),
        NOW,
      ).error,
    ).toContain('в будущем');

    const ok = validateAvailabilityForm(
      form({ availabilityMode: 'PREORDER', preorderShipDate: '2026-04-15' }),
      NOW,
    );
    expect(ok.error).toBeNull();
    expect(ok.payload?.preorderShipDate).toBe('2026-04-15T00:00:00.000Z');
  });

  it('LIMITED_EDITION проверяет тираж и номер', () => {
    expect(
      validateAvailabilityForm(form({ availabilityMode: 'LIMITED_EDITION' }), NOW).error,
    ).toContain('размер тиража');

    expect(
      validateAvailabilityForm(
        form({
          availabilityMode: 'LIMITED_EDITION',
          editionSize: '5',
          editionNumber: '6',
        }),
        NOW,
      ).error,
    ).toContain('не больше размера тиража');

    const ok = validateAvailabilityForm(
      form({ availabilityMode: 'LIMITED_EDITION', editionSize: '5', editionNumber: '2' }),
      NOW,
    );
    expect(ok.payload).toMatchObject({ editionSize: 5, editionNumber: 2 });
  });

  it('поля чужого режима не отправляются', () => {
    expect(
      validateAvailabilityForm(
        form({ availabilityMode: 'IN_STOCK', productionDaysMin: '3' }),
        NOW,
      ).error,
    ).toContain('не заполняются');
  });
});

describe('toAvailabilityForm', () => {
  it('переносит значения товара в строки формы', () => {
    const product = {
      availabilityMode: 'PREORDER',
      productionDaysMin: null,
      productionDaysMax: null,
      preorderShipDate: '2026-04-15T00:00:00.000Z',
      editionSize: null,
      editionNumber: null,
    } as unknown as SellerProduct;

    expect(toAvailabilityForm(product)).toMatchObject({
      availabilityMode: 'PREORDER',
      preorderShipDate: '2026-04-15',
    });
  });
});
