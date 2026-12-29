/**
 * Намерение поискового запроса (`AI-F03`, PRODUCT_MAP §6.2): товар, бренд, материал,
 * подарок или информационный вопрос. Правила — по словам запроса, без модели.
 */
export type SearchIntent = 'PRODUCT' | 'BRAND' | 'MATERIAL' | 'GIFT' | 'INFO';

export interface IntentContext {
  /** Запрос совпал с названием витринного бренда (проверяет `shops.searchBrands`). */
  readonly brandMatched: boolean;
  /** Слова материалов: значения и синонимы определений «Материал». */
  readonly materialWords: readonly string[];
}

/**
 * Границы слова для кириллицы: `\b` в JS опирается на `\w` (`[A-Za-z0-9_]`),
 * поэтому русские слова им не ограничиваются — используем явные классы Unicode.
 */
const BEFORE_WORD = '(?<![\\p{L}\\p{N}])';
const AFTER_WORD = '(?![\\p{L}\\p{N}])';

/** Вопрос или служебная тема: «как ухаживать», «доставка», «возврат». */
const INFO_PATTERNS: readonly RegExp[] = [
  /^(как|что|почему|зачем|где|куда|когда|можно ли|сколько)(?![\p{L}\p{N}])/u,
  new RegExp(
    `${BEFORE_WORD}(доставка|возврат|оплата|гарантия|уход|инструкция|правила|размерная сетка)${AFTER_WORD}`,
    'u',
  ),
];

/** Подарочный запрос: получатель — сигнал, а не жёсткий фильтр (§6.2). */
const GIFT_PATTERNS: readonly RegExp[] = [
  new RegExp(`${BEFORE_WORD}(подарок|подарки|подарить|подарочный)${AFTER_WORD}`, 'u'),
  new RegExp(
    `${BEFORE_WORD}(маме|папе|другу|подруге|бабушке|дедушке|сестре|брату|коллеге|ребенку|женщине|мужчине)${AFTER_WORD}`,
    'u',
  ),
  new RegExp(
    `${BEFORE_WORD}(на день рождения|к празднику|к пятнице|к дате|новый год|8 марта|23 февраля)${AFTER_WORD}`,
    'u',
  ),
];

const BRAND_PREFIX = /^(бренд|марка|мастерская)(?![\p{L}\p{N}])/u;

export function detectIntent(normalized: string, context: IntentContext): SearchIntent {
  if (normalized.length === 0) {
    return 'PRODUCT';
  }
  if (INFO_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return 'INFO';
  }
  if (GIFT_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return 'GIFT';
  }

  const tokens = normalized.split(/\s+/).filter((token) => token.length > 0);
  const materials = new Set(context.materialWords);
  if (tokens.length > 0 && tokens.every((token) => materials.has(token))) {
    return 'MATERIAL';
  }
  if (context.brandMatched || BRAND_PREFIX.test(normalized)) {
    return 'BRAND';
  }
  return 'PRODUCT';
}
