/**
 * Автопроверка полноты карточки (этап 2.2 программы, `TS-02`, `AI-B03`, `STF-17`).
 * Домен не знает ни Nest, ни Prisma: на входе — снимок карточки и справочные данные
 * (словарь слов, медиана цен категории), на выходе — оценка 0–100, замечания с полями
 * и итоговое состояние проверки. ML-проверка фото отсутствует (`ST-12`).
 */

export type QualityIssueSeverity = 'BLOCKING' | 'WARNING';

export type QualityIssueCode =
  | 'ATTRIBUTES_REQUIRED'
  | 'PHOTOS_MIN'
  | 'PHOTO_RESOLUTION'
  | 'DESCRIPTION_LENGTH'
  | 'BANNED_WORDS'
  | 'PRICE_SUSPICIOUS'
  | 'DUPLICATE_PHOTOS';

/** Поле карточки, к которому относится замечание: кабинет бренда ведёт по нему к правке. */
export type QualityIssueField =
  | 'title'
  | 'description'
  | 'materials'
  | 'tags'
  | 'images'
  | 'attributes'
  | 'price';

export interface QualityIssue {
  readonly code: QualityIssueCode;
  readonly severity: QualityIssueSeverity;
  readonly field: QualityIssueField;
  readonly message: string;
  /** Машиночитаемые детали: слово, счётчик, коды характеристик. */
  readonly details?: Readonly<Record<string, string | number | readonly string[]>>;
}

/** Оценка ниже порога или любое блокирующее замечание → `CHANGES_REQUESTED`. */
export const QUALITY_PASS_THRESHOLD = 60;
export const MIN_PHOTOS = 3;
export const MIN_PHOTO_SIDE_PX = 800;
export const MIN_DESCRIPTION_LENGTH = 80;
/** Медиану считаем, только когда в категории достаточно опубликованных товаров. */
export const CATEGORY_MEDIAN_MIN_SAMPLE = 5;
/** Ниже 30% медианы категории — подозрительно дёшево, выше 300% — подозрительно дорого. */
export const PRICE_BELOW_MEDIAN_RATIO = 0.3;
export const PRICE_ABOVE_MEDIAN_RATIO = 3;

/** Штраф за код замечания: несколько замечаний одного кода снижают оценку один раз. */
const ISSUE_PENALTY: Readonly<Record<QualityIssueCode, number>> = {
  ATTRIBUTES_REQUIRED: 20,
  PHOTOS_MIN: 25,
  PHOTO_RESOLUTION: 10,
  DESCRIPTION_LENGTH: 15,
  BANNED_WORDS: 30,
  PRICE_SUSPICIOUS: 10,
  DUPLICATE_PHOTOS: 15,
};

/** Фото карточки для проверки: файл `media` знает размеры и хеш, внешняя ссылка — нет. */
export interface QualityPhoto {
  /** Внешняя ссылка; у файлов `media` — `null`. */
  readonly url: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly checksumSha256: string | null;
}

export interface ListingQualityInput {
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly photos: readonly QualityPhoto[];
  /** Коды обязательных характеристик категории без значения. */
  readonly missingAttributes: readonly string[];
  readonly priceMinor: number;
  /** Медиана `priceFromMinor` видимых опубликованных товаров категории. */
  readonly categoryMedianPriceMinor: number | null;
  readonly categorySampleSize: number;
  readonly bannedWords: readonly string[];
}

export interface ListingQualityResult {
  readonly score: number;
  readonly issues: readonly QualityIssue[];
  readonly passed: boolean;
  readonly reviewState: 'AUTO_REVIEW' | 'CHANGES_REQUESTED';
}

/** Полная автопроверка карточки: правила независимы, оценка — 100 минус штрафы. */
export function checkListingQuality(input: ListingQualityInput): ListingQualityResult {
  const issues: QualityIssue[] = [
    ...attributeIssues(input),
    ...photoIssues(input),
    ...descriptionIssues(input),
    ...bannedWordIssues(input),
    ...priceIssues(input),
  ];

  const penalized = new Set<QualityIssueCode>();
  let penalty = 0;
  for (const issue of issues) {
    if (penalized.has(issue.code)) {
      continue;
    }
    penalized.add(issue.code);
    penalty += ISSUE_PENALTY[issue.code];
  }

  const score = Math.max(0, 100 - penalty);
  const blocking = issues.some((issue) => issue.severity === 'BLOCKING');
  const passed = !blocking && score >= QUALITY_PASS_THRESHOLD;

  return {
    score,
    issues,
    passed,
    reviewState: passed ? 'AUTO_REVIEW' : 'CHANGES_REQUESTED',
  };
}

function attributeIssues(input: ListingQualityInput): QualityIssue[] {
  if (input.missingAttributes.length === 0) {
    return [];
  }
  return [
    {
      code: 'ATTRIBUTES_REQUIRED',
      severity: 'BLOCKING',
      field: 'attributes',
      message: 'Заполните обязательные характеристики категории',
      details: { codes: [...input.missingAttributes] },
    },
  ];
}

function photoIssues(input: ListingQualityInput): QualityIssue[] {
  const issues: QualityIssue[] = [];

  if (input.photos.length < MIN_PHOTOS) {
    issues.push({
      code: 'PHOTOS_MIN',
      severity: 'BLOCKING',
      field: 'images',
      message: `Нужно не меньше ${MIN_PHOTOS} фотографий`,
      details: { count: input.photos.length, min: MIN_PHOTOS },
    });
  }

  // Размеры известны только у файлов `media`: внешние ссылки не проверяем.
  const tooSmall = input.photos.filter(
    (photo) =>
      photo.width !== null &&
      photo.height !== null &&
      Math.min(photo.width, photo.height) < MIN_PHOTO_SIDE_PX,
  );
  if (tooSmall.length > 0) {
    issues.push({
      code: 'PHOTO_RESOLUTION',
      severity: 'WARNING',
      field: 'images',
      message: `Фото меньше ${MIN_PHOTO_SIDE_PX}×${MIN_PHOTO_SIDE_PX} px`,
      details: { count: tooSmall.length, minSidePx: MIN_PHOTO_SIDE_PX },
    });
  }

  const duplicates = countDuplicates(input.photos);
  if (duplicates > 0) {
    issues.push({
      code: 'DUPLICATE_PHOTOS',
      severity: 'BLOCKING',
      field: 'images',
      message: 'Фотографии повторяются',
      details: { duplicates },
    });
  }

  return issues;
}

function descriptionIssues(input: ListingQualityInput): QualityIssue[] {
  const length = input.description.trim().length;
  if (length >= MIN_DESCRIPTION_LENGTH) {
    return [];
  }
  return [
    {
      code: 'DESCRIPTION_LENGTH',
      severity: 'BLOCKING',
      field: 'description',
      message: `Описание короче ${MIN_DESCRIPTION_LENGTH} символов`,
      details: { length, min: MIN_DESCRIPTION_LENGTH },
    },
  ];
}

function bannedWordIssues(input: ListingQualityInput): QualityIssue[] {
  if (input.bannedWords.length === 0) {
    return [];
  }
  const fields: readonly { readonly field: QualityIssueField; readonly text: string }[] = [
    { field: 'title', text: input.title },
    { field: 'description', text: input.description },
    { field: 'materials', text: input.materials.join(' ') },
    { field: 'tags', text: input.tags.join(' ') },
  ];

  const issues: QualityIssue[] = [];
  for (const { field, text } of fields) {
    for (const word of matchBannedWords(text, input.bannedWords)) {
      issues.push({
        code: 'BANNED_WORDS',
        severity: 'BLOCKING',
        field,
        message: `Запрещённое слово в поле «${field}»: ${word}`,
        details: { word },
      });
    }
  }
  return issues;
}

function priceIssues(input: ListingQualityInput): QualityIssue[] {
  const median = input.categoryMedianPriceMinor;
  if (
    median === null ||
    median <= 0 ||
    input.priceMinor <= 0 ||
    input.categorySampleSize < CATEGORY_MEDIAN_MIN_SAMPLE
  ) {
    return [];
  }

  const ratio = input.priceMinor / median;
  if (ratio < PRICE_BELOW_MEDIAN_RATIO) {
    return [
      {
        code: 'PRICE_SUSPICIOUS',
        severity: 'WARNING',
        field: 'price',
        message: 'Цена ниже 30% медианы категории',
        details: { medianMinor: median, priceMinor: input.priceMinor },
      },
    ];
  }
  if (ratio > PRICE_ABOVE_MEDIAN_RATIO) {
    return [
      {
        code: 'PRICE_SUSPICIOUS',
        severity: 'WARNING',
        field: 'price',
        message: 'Цена выше 300% медианы категории',
        details: { medianMinor: median, priceMinor: input.priceMinor },
      },
    ];
  }
  return [];
}

/** Запрещённые слова, найденные в тексте карточки: сравнение без учёта регистра и `ё`. */
function matchBannedWords(text: string, bannedWords: readonly string[]): string[] {
  const haystack = normalizeText(text);
  if (haystack.length === 0) {
    return [];
  }
  const matched: string[] = [];
  for (const word of bannedWords) {
    const needle = normalizeText(word);
    if (needle.length > 0 && haystack.includes(needle)) {
      matched.push(word);
    }
  }
  return matched;
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** Сколько групп повторов в галерее: одинаковый хеш файла или одинаковая внешняя ссылка. */
function countDuplicates(photos: readonly QualityPhoto[]): number {
  let duplicates = 0;

  const checksums = new Map<string, number>();
  for (const photo of photos) {
    if (photo.checksumSha256 !== null) {
      checksums.set(photo.checksumSha256, (checksums.get(photo.checksumSha256) ?? 0) + 1);
    }
  }
  for (const count of checksums.values()) {
    if (count > 1) {
      duplicates += 1;
    }
  }

  const urls = new Map<string, number>();
  for (const photo of photos) {
    if (photo.url !== null) {
      urls.set(photo.url, (urls.get(photo.url) ?? 0) + 1);
    }
  }
  for (const count of urls.values()) {
    if (count > 1) {
      duplicates += 1;
    }
  }

  return duplicates;
}
