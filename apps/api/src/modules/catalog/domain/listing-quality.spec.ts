import { describe, expect, it } from 'vitest';
import {
  checkListingQuality,
  MIN_DESCRIPTION_LENGTH,
  MIN_PHOTOS,
  QUALITY_PASS_THRESHOLD,
  type ListingQualityInput,
  type QualityPhoto,
} from './listing-quality.js';

const LONG_DESCRIPTION =
  'Плед ручной работы из мериносовой шерсти: крупная вязка, мягкая фактура, подойдёт для дома и дачи.';

function photo(overrides: Partial<QualityPhoto> = {}): QualityPhoto {
  return { url: null, width: 1600, height: 1200, checksumSha256: 'hash-1', ...overrides };
}

function photoSet(count = MIN_PHOTOS): QualityPhoto[] {
  return Array.from({ length: count }, (_, index) =>
    photo({ checksumSha256: `hash-${index + 1}` }),
  );
}

function input(overrides: Partial<ListingQualityInput> = {}): ListingQualityInput {
  return {
    title: 'Плед из мериноса',
    description: LONG_DESCRIPTION,
    materials: ['шерсть'],
    tags: [],
    photos: photoSet(),
    missingAttributes: [],
    priceMinor: 450_000,
    categoryMedianPriceMinor: 450_000,
    categorySampleSize: 12,
    bannedWords: ['реплика', 'подделка'],
    ...overrides,
  };
}

describe('checkListingQuality: полная карточка', () => {
  it('полная карточка проходит без замечаний и получает AUTO_REVIEW', () => {
    const result = checkListingQuality(input());

    expect(result.score).toBe(100);
    expect(result.issues).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.reviewState).toBe('AUTO_REVIEW');
  });

  it('предупреждения не мешают AUTO_REVIEW, пока оценка выше порога', () => {
    const result = checkListingQuality(
      input({ photos: [photo({ width: 600, height: 600 }), ...photoSet().slice(1)] }),
    );

    expect(result.issues.map((issue) => issue.code)).toEqual(['PHOTO_RESOLUTION']);
    expect(result.score).toBe(90);
    expect(result.passed).toBe(true);
    expect(result.reviewState).toBe('AUTO_REVIEW');
  });
});

describe('checkListingQuality: обязательные характеристики', () => {
  it('пустой обязательный атрибут — блокирующее замечание с кодами', () => {
    const result = checkListingQuality(input({ missingAttributes: ['material', 'size'] }));

    expect(result.issues).toEqual([
      {
        code: 'ATTRIBUTES_REQUIRED',
        severity: 'BLOCKING',
        field: 'attributes',
        message: 'Заполните обязательные характеристики категории',
        details: { codes: ['material', 'size'] },
      },
    ]);
    expect(result.reviewState).toBe('CHANGES_REQUESTED');
  });
});

describe('checkListingQuality: фотографии', () => {
  it('меньше трёх фото — блокирующее замечание с количеством', () => {
    const result = checkListingQuality(input({ photos: photoSet(2) }));

    expect(result.issues[0]).toMatchObject({
      code: 'PHOTOS_MIN',
      severity: 'BLOCKING',
      field: 'images',
      details: { count: 2, min: MIN_PHOTOS },
    });
    expect(result.score).toBe(100 - 25);
    expect(result.reviewState).toBe('CHANGES_REQUESTED');
  });

  it('маленькое фото — предупреждение, внешние ссылки без размеров не проверяются', () => {
    const result = checkListingQuality(
      input({
        photos: [
          photo({ width: 640, height: 1200 }),
          ...photoSet().slice(1),
          { url: 'https://example.com/a.jpg', width: null, height: null, checksumSha256: null },
        ],
      }),
    );

    expect(result.issues.map((issue) => issue.code)).toEqual(['PHOTO_RESOLUTION']);
    expect(result.issues[0]?.severity).toBe('WARNING');
    expect(result.issues[0]?.details).toMatchObject({ count: 1 });
  });

  it('одинаковый хеш файла — блокирующий дубликат', () => {
    const result = checkListingQuality(
      input({
        photos: [photo({ checksumSha256: 'same' }), photo({ checksumSha256: 'same' }), photo()],
      }),
    );

    expect(result.issues.map((issue) => issue.code)).toEqual(['DUPLICATE_PHOTOS']);
    expect(result.issues[0]?.details).toMatchObject({ duplicates: 1 });
    expect(result.reviewState).toBe('CHANGES_REQUESTED');
  });

  it('одинаковая внешняя ссылка тоже считается дубликатом', () => {
    const url = 'https://example.com/same.jpg';
    const external = (): QualityPhoto => ({
      url,
      width: null,
      height: null,
      checksumSha256: null,
    });

    const result = checkListingQuality(input({ photos: [photo(), external(), external()] }));

    expect(result.issues.map((issue) => issue.code)).toEqual(['DUPLICATE_PHOTOS']);
  });
});

describe('checkListingQuality: описание и запрещённые слова', () => {
  it('короткое описание — блокирующее замечание с длиной', () => {
    const result = checkListingQuality(input({ description: 'Коротко' }));

    expect(result.issues[0]).toMatchObject({
      code: 'DESCRIPTION_LENGTH',
      severity: 'BLOCKING',
      field: 'description',
      details: { length: 'Коротко'.length, min: MIN_DESCRIPTION_LENGTH },
    });
    expect(result.reviewState).toBe('CHANGES_REQUESTED');
  });

  it('слово из словаря в названии — блокирующее замечание без учёта регистра', () => {
    const result = checkListingQuality(input({ title: 'Сумка РЕПЛИКА люкс' }));

    expect(result.issues).toEqual([
      {
        code: 'BANNED_WORDS',
        severity: 'BLOCKING',
        field: 'title',
        message: 'Запрещённое слово в поле «title»: реплика',
        details: { word: 'реплика' },
      },
    ]);
    expect(result.reviewState).toBe('CHANGES_REQUESTED');
  });

  it('слово в описании, материалах или тегах тоже ловится, штраф один на код', () => {
    const result = checkListingQuality(
      input({
        description: `${LONG_DESCRIPTION} Это подделка.`,
        materials: ['реплика'],
        tags: ['подделка'],
      }),
    );

    expect(result.issues).toHaveLength(3);
    expect(result.issues.every((issue) => issue.code === 'BANNED_WORDS')).toBe(true);
    expect(result.issues.map((issue) => issue.field)).toEqual(['description', 'materials', 'tags']);
    expect(result.score).toBe(100 - 30);
  });

  it('правило молчит при пустом словаре', () => {
    const result = checkListingQuality(input({ title: 'Реплика', bannedWords: [] }));

    expect(result.issues).toEqual([]);
  });
});

describe('checkListingQuality: подозрительная цена', () => {
  it('цена ниже 30% медианы — предупреждение с медианой', () => {
    const result = checkListingQuality(input({ priceMinor: 100_000 }));

    expect(result.issues[0]).toMatchObject({
      code: 'PRICE_SUSPICIOUS',
      severity: 'WARNING',
      field: 'price',
      details: { medianMinor: 450_000, priceMinor: 100_000 },
    });
    expect(result.score).toBe(90);
    expect(result.reviewState).toBe('AUTO_REVIEW');
  });

  it('цена выше 300% медианы — тоже предупреждение', () => {
    const result = checkListingQuality(input({ priceMinor: 2_000_000 }));

    expect(result.issues[0]?.message).toBe('Цена выше 300% медианы категории');
  });

  it('цена в коридоре и маленькая выборка правилу не подсуживаются', () => {
    const inRange = checkListingQuality(input({ priceMinor: 460_000 }));
    expect(inRange.issues).toEqual([]);

    const fewProducts = checkListingQuality(input({ priceMinor: 1_000, categorySampleSize: 3 }));
    expect(fewProducts.issues).toEqual([]);
  });

  it('без медианы категории правило молчит', () => {
    const result = checkListingQuality(
      input({ priceMinor: 1_000, categoryMedianPriceMinor: null, categorySampleSize: 0 }),
    );

    expect(result.issues).toEqual([]);
  });
});

describe('checkListingQuality: границы оценки', () => {
  it('сумма штрафов не опускает оценку ниже нуля, порог даёт CHANGES_REQUESTED', () => {
    const result = checkListingQuality(
      input({
        description: 'Коротко',
        title: 'Реплика',
        photos: photoSet(1),
        missingAttributes: ['material'],
        priceMinor: 1_000,
      }),
    );

    expect(result.score).toBe(0);
    expect(result.score).toBeLessThan(QUALITY_PASS_THRESHOLD);
    expect(result.passed).toBe(false);
    expect(result.reviewState).toBe('CHANGES_REQUESTED');
  });
});

