import { describe, expect, it } from 'vitest';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  assertCoverContrast,
  assertNoExternalPurchaseCalls,
  contrastRatio,
  coverColors,
  DEFAULT_COVER_OVERLAY_COLOR,
  DEFAULT_COVER_TEXT_COLOR,
  findExternalPurchaseCall,
  MIN_COVER_CONTRAST,
  normalizeBlocks,
  spaceWarnings,
  type ShopBlockInput,
  type ShopBlockLike,
} from './space.js';

function block(overrides: Partial<ShopBlockInput> = {}): ShopBlockInput {
  return {
    type: 'STORY',
    title: null,
    body: 'История мастерской',
    mediaIds: [],
    content: null,
    ...overrides,
  };
}

function saved(overrides: Partial<ShopBlockLike> = {}): ShopBlockLike {
  return { type: 'STORY', mediaIds: [], content: null, ...overrides };
}

describe('контраст обложки (STU-05)', () => {
  it('считает контраст по WCAG: белый на чёрном — 21:1, тот же цвет — 1:1', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });

  it('без контента подставляет белый текст на тёмной подложке', () => {
    expect(coverColors(null)).toEqual({
      textColor: DEFAULT_COVER_TEXT_COLOR,
      overlayColor: DEFAULT_COVER_OVERLAY_COLOR,
    });
  });

  it('низкий контраст — предупреждение, а не блокер: без согласия 422, с согласием проходит', () => {
    const blocks = [
      block({
        type: 'COVER',
        content: { textColor: '#cccccc', overlayColor: '#ffffff' },
      }),
    ];
    expect(spaceWarnings(blocks)).toEqual([
      expect.objectContaining({
        code: 'CONTRAST_TOO_LOW',
        blockType: 'COVER',
        required: MIN_COVER_CONTRAST,
      }),
    ]);

    try {
      assertCoverContrast(blocks, false);
      expect.unreachable('ожидалась ошибка CONTRAST_TOO_LOW');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('CONTRAST_TOO_LOW');
    }
    expect(() => assertCoverContrast(blocks, true)).not.toThrow();
  });

  it('контрастная обложка не даёт предупреждений', () => {
    const blocks = [
      block({ type: 'COVER', content: { textColor: '#ffffff', overlayColor: '#111111' } }),
    ];
    expect(spaceWarnings(blocks)).toEqual([]);
    expect(() => assertCoverContrast(blocks, false)).not.toThrow();
  });
});

describe('нормализация блоков', () => {
  it('повтор типа блока — 422 VALIDATION_ERROR', () => {
    try {
      normalizeBlocks([block(), block()]);
      expect.unreachable('ожидалась ошибка VALIDATION_ERROR');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('обложка получает цвета по умолчанию, ссылки обрезаются', () => {
    const [cover, links] = normalizeBlocks([
      block({ type: 'COVER', content: null }),
      block({
        type: 'LINKS',
        content: { links: [{ url: ' https://example.com ', label: ' Сайт ' }] },
      }),
    ]);
    expect(cover?.content).toEqual({
      textColor: DEFAULT_COVER_TEXT_COLOR,
      overlayColor: DEFAULT_COVER_OVERLAY_COLOR,
    });
    expect(links?.content?.links).toEqual([{ url: 'https://example.com', label: 'Сайт' }]);
  });

  it('больше 12 файлов в блоке — 422 VALIDATION_ERROR', () => {
    const mediaIds = Array.from({ length: 13 }, (_, index) => `media-${index}`);
    try {
      normalizeBlocks([block({ mediaIds })]);
      expect.unreachable('ожидалась ошибка VALIDATION_ERROR');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('запрет внешних призывов покупать (BRD-07)', () => {
  it('находит призывы купить вне платформы', () => {
    expect(findExternalPurchaseCall('Купить на сайте бренда дешевле')).not.toBeNull();
    expect(findExternalPurchaseCall('Заказ в директ — пишите в директ')).not.toBeNull();
    expect(findExternalPurchaseCall('Оплата на карту напрямую')).not.toBeNull();
    expect(findExternalPurchaseCall('Покупки вне ARTIMA не поддерживаются')).not.toBeNull();
  });

  it('обычный текст и ссылка на сайт бренда разрешены', () => {
    expect(findExternalPurchaseCall('Мастерская работает с 2014 года')).toBeNull();
    expect(
      findExternalPurchaseCall('Смотрите процесс в нашем портфолио'),
    ).toBeNull();
  });

  it('проверяет подписи ссылок и alt-тексты, а не URL', () => {
    const clean = [
      block({
        type: 'LINKS',
        content: { links: [{ url: 'https://brand.example.com', label: 'Сайт бренда' }] },
      }),
    ];
    expect(() => assertNoExternalPurchaseCalls(clean)).not.toThrow();

    const dirty = [
      block({
        type: 'LINKS',
        content: { links: [{ url: 'https://brand.example.com', label: 'Купить на сайте' }] },
      }),
    ];
    try {
      assertNoExternalPurchaseCalls(dirty);
      expect.unreachable('ожидалась ошибка EXTERNAL_PURCHASE_CALL');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('EXTERNAL_PURCHASE_CALL');
    }
  });
});

describe('предупреждения доступности', () => {
  it('медиа без alt-текста даёт MISSING_ALT, заполненные alt — нет', () => {
    const missing = spaceWarnings([saved({ type: 'WORKSHOP', mediaIds: ['m1', 'm2'] })]);
    expect(missing).toEqual([
      expect.objectContaining({ code: 'MISSING_ALT', blockType: 'WORKSHOP' }),
    ]);

    const filled = spaceWarnings([
      saved({ type: 'WORKSHOP', mediaIds: ['m1'], content: { alts: ['Мастерская у моря'] } }),
    ]);
    expect(filled).toEqual([]);
  });
});
