import { describe, expect, it } from 'vitest';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  MAX_STOREFRONT_SLOTS,
  assertSlotPeriod,
  assertSlotSourceAllowed,
  isSlotActive,
  normalizeSlotInputs,
  type StorefrontSlotInput,
} from './storefront.entity.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function input(overrides: Partial<StorefrontSlotInput> = {}): StorefrontSlotInput {
  return {
    source: 'EDITORIAL',
    targetType: 'PRODUCT',
    targetId: 'p1',
    title: null,
    startsAt: null,
    endsAt: null,
    ...overrides,
  };
}

describe('assertSlotSourceAllowed (D-14)', () => {
  it('пропускает только редакционный источник', () => {
    expect(() => assertSlotSourceAllowed('EDITORIAL')).not.toThrow();
  });

  it('«продвижение» и авто-фолбэк не создаются — 422 SLOT_SOURCE_INVALID', () => {
    for (const source of ['PROMO', 'AUTO'] as const) {
      try {
        assertSlotSourceAllowed(source);
        expect.unreachable('должна быть ошибка');
      } catch (error) {
        expect(isDomainError(error)).toBe(true);
        expect(isDomainError(error) && error.code).toBe('SLOT_SOURCE_INVALID');
        expect(isDomainError(error) && error.httpStatus).toBe(422);
      }
    }
  });
});

describe('isSlotActive', () => {
  it('без периода слот активен', () => {
    expect(isSlotActive({ startsAt: null, endsAt: null }, NOW)).toBe(true);
  });

  it('до начала и после окончания периода слот не активен', () => {
    expect(isSlotActive({ startsAt: new Date(NOW.getTime() + DAY), endsAt: null }, NOW)).toBe(
      false,
    );
    expect(isSlotActive({ startsAt: null, endsAt: new Date(NOW.getTime() - DAY) }, NOW)).toBe(
      false,
    );
  });

  it('границы периода: начало включительно, окончание не включительно', () => {
    expect(isSlotActive({ startsAt: NOW, endsAt: null }, NOW)).toBe(true);
    expect(isSlotActive({ startsAt: null, endsAt: NOW }, NOW)).toBe(false);
    expect(
      isSlotActive({ startsAt: new Date(NOW.getTime() - DAY), endsAt: new Date(NOW.getTime() + DAY) }, NOW),
    ).toBe(true);
  });
});

describe('assertSlotPeriod', () => {
  it('окончание раньше или равно началу — 422 VALIDATION_ERROR', () => {
    for (const endsAt of [new Date(NOW.getTime() - DAY), NOW]) {
      try {
        assertSlotPeriod(NOW, endsAt);
        expect.unreachable('должна быть ошибка');
      } catch (error) {
        expect(isDomainError(error) && error.code).toBe('VALIDATION_ERROR');
      }
    }
  });

  it('пустые границы и корректный период допустимы', () => {
    expect(() => assertSlotPeriod(null, null)).not.toThrow();
    expect(() => assertSlotPeriod(NOW, new Date(NOW.getTime() + DAY))).not.toThrow();
  });
});

describe('normalizeSlotInputs', () => {
  it('обрезает объект и заголовок, пустой заголовок — null', () => {
    const [slot] = normalizeSlotInputs([
      input({ targetId: '  p1  ', title: '  Выбор недели  ' }),
      input({ targetId: 'p2', title: '   ' }),
    ]);

    expect(slot?.targetId).toBe('p1');
    expect(slot?.title).toBe('Выбор недели');
    expect(normalizeSlotInputs([input({ title: '   ' })])[0]?.title).toBeNull();
  });

  it('пустой объект слота — 422 VALIDATION_ERROR', () => {
    try {
      normalizeSlotInputs([input({ targetId: '   ' })]);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('больше лимита слотов в месте — 422 VALIDATION_ERROR', () => {
    const many = Array.from({ length: MAX_STOREFRONT_SLOTS + 1 }, (_, index) =>
      input({ targetId: `p${String(index)}` }),
    );
    try {
      normalizeSlotInputs(many);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('источник PROMO отклоняется до сохранения', () => {
    try {
      normalizeSlotInputs([input({ source: 'PROMO' })]);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('SLOT_SOURCE_INVALID');
    }
  });
});
