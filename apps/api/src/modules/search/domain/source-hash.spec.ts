import { describe, expect, it } from 'vitest';
import { hashDocument } from './source-hash.js';

const DOCUMENT = 'Плед из шерсти.\nКатегория: Дом и интерьер / Текстиль / Пледы.';

describe('hashDocument', () => {
  it('возвращает стабильный sha256 в hex', () => {
    const hash = hashDocument(DOCUMENT, 'embed-5-fast');

    expect(hash).toBe(hashDocument(DOCUMENT, 'embed-5-fast'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('меняется при изменении документа', () => {
    expect(hashDocument(`${DOCUMENT} `, 'embed-5-fast')).not.toBe(
      hashDocument(DOCUMENT, 'embed-5-fast'),
    );
  });

  it('меняется при смене модели: векторы инвалидируются без флага', () => {
    expect(hashDocument(DOCUMENT, 'embed-5-fast')).not.toBe(hashDocument(DOCUMENT, 'other-model'));
  });
});
