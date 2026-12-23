/** Тот же формат, что проверяет `Product_slug_format_chk`: 3–120 символов, латиница, цифры, дефис. */
const PRODUCT_SLUG_PATTERN = /^[a-z0-9-]{3,120}$/;

export const MAX_PRODUCT_SLUG_LENGTH = 120;
const MIN_PRODUCT_SLUG_LENGTH = 3;
/** Адрес по умолчанию, если из названия не вышло трёх символов («Я», эмодзи, пусто). */
const FALLBACK_SLUG = 'tovar';

/** Транслитерация в латиницу: русский алфавит, украинские и казахские буквы. */
const TRANSLIT: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  і: 'i',
  ї: 'i',
  є: 'e',
  ґ: 'g',
  ә: 'a',
  қ: 'k',
  ң: 'n',
  ө: 'o',
  ұ: 'u',
  ү: 'u',
  һ: 'h',
};

export function normalizeProductSlug(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidProductSlug(value: string): boolean {
  return PRODUCT_SLUG_PATTERN.test(value);
}

/**
 * Адрес товара из названия: «Плед крупной вязки» → `pled-krupnoy-vyazki`.
 * Всё, что не латиница и не цифра, становится дефисом; дефисы схлопываются,
 * по краям срезаются, длина ограничена 120 символами.
 */
export function slugifyTitle(title: string): string {
  let transliterated = '';
  for (const char of normalizeProductSlug(title)) {
    if ((char >= 'a' && char <= 'z') || (char >= '0' && char <= '9')) {
      transliterated += char;
    } else {
      transliterated += TRANSLIT[char] ?? '-';
    }
  }
  return finalizeSlug(transliterated);
}

/** Кандидат адреса: `1` → base, `2` → `base-2`, `3` → `base-3` … всегда ≤ 120 символов. */
export function withSlugSuffix(base: string, attempt: number): string {
  return joinSlug(base, attempt <= 1 ? '' : `-${attempt}`);
}

/** Случайный хвост для последней попытки: `withSlugTail('pled', 'a1b2c3')` → `pled-a1b2c3`. */
export function withSlugTail(base: string, tail: string): string {
  const cleaned = tail.toLowerCase().replace(/[^a-z0-9]/g, '');
  return joinSlug(base, cleaned.length > 0 ? `-${cleaned}` : '');
}

function joinSlug(base: string, suffix: string): string {
  const limit = MAX_PRODUCT_SLUG_LENGTH - suffix.length;
  const head = trimDashes(base.slice(0, Math.max(limit, MIN_PRODUCT_SLUG_LENGTH)));
  const safeHead = head.length >= MIN_PRODUCT_SLUG_LENGTH ? head : FALLBACK_SLUG;
  return `${safeHead}${suffix}`;
}

function finalizeSlug(value: string): string {
  const cleaned = trimDashes(value.replace(/-{2,}/g, '-')).slice(0, MAX_PRODUCT_SLUG_LENGTH);
  const trimmed = trimDashes(cleaned);
  return trimmed.length >= MIN_PRODUCT_SLUG_LENGTH ? trimmed : FALLBACK_SLUG;
}

function trimDashes(value: string): string {
  return value.replace(/^-+|-+$/g, '');
}

export const MAX_PRODUCT_IMAGES = 10;
export const MAX_PRODUCT_VARIANTS = 20;
export const MAX_VARIANTS_PER_ORDER_ITEM = 10;

