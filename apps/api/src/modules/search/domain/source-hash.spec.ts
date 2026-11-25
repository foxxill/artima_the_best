import { describe, expect, it } from 'vitest';
import { hashDocument } from './source-hash.js';

const DOCUMENT = 'Плед из шерсти.\nКатегория: Дом и интерьер / Текстиль / Пледы.';

describe('hashDocument', () => {
  it('возвращает стабильный sha256 в hex', () => {
    const hash = hashDocument(DOCUMENT, 'embed-5-fast', 1024);

    expect(hash).toBe(hashDocument(DOCUMENT, 'embed-5-fast', 1024));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('меняется при изменении документа', () => {
    expect(hashDocument(`${DOCUMENT} `, 'embed-5-fast', 1024)).not.toBe(
      hashDocument(DOCUMENT, 'embed-5-fast', 1024),
    );
  });

  it('меняется при смене модели: векторы инвалидируются без флага', () => {
    expect(hashDocument(DOCUMENT, 'embed-5-fast', 1024)).not.toBe(
      hashDocument(DOCUMENT, 'other-model', 1024),
    );
  });

  it('меняется при смене размерности: 2048 → 1024 требует пересчёта', () => {
    expect(hashDocument(DOCUMENT, 'embed-5-fast', 1024)).not.toBe(
      hashDocument(DOCUMENT, 'embed-5-fast', 2048),
    );
  });
});
