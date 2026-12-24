import {
  isValidSlug,
  normalizeSlug,
  slugifyText,
  withSlugSuffix as withSuffix,
  withSlugTail as withTail,
  type SlugRules,
} from '../../../shared/kernel/slug.js';

/** Тот же формат, что проверяет `Product_slug_format_chk`: 3–120 символов, латиница, цифры, дефис. */
export const MAX_PRODUCT_SLUG_LENGTH = 120;
const MIN_PRODUCT_SLUG_LENGTH = 3;
/** Адрес по умолчанию, если из названия не вышло трёх символов («Я», эмодзи, пусто). */
const FALLBACK_SLUG = 'tovar';

/** Правила адреса товара и категории: общий генератор `shared/kernel/slug.ts`. */
export const PRODUCT_SLUG_RULES: SlugRules = {
  minLength: MIN_PRODUCT_SLUG_LENGTH,
  maxLength: MAX_PRODUCT_SLUG_LENGTH,
  fallback: FALLBACK_SLUG,
};

export function normalizeProductSlug(value: string): string {
  return normalizeSlug(value);
}

export function isValidProductSlug(value: string): boolean {
  return isValidSlug(value, PRODUCT_SLUG_RULES);
}

/**
 * Адрес товара из названия: «Плед крупной вязки» → `pled-krupnoy-vyazki`.
 * Всё, что не латиница и не цифра, становится дефисом; дефисы схлопываются,
 * по краям срезаются, длина ограничена 120 символами.
 */
export function slugifyTitle(title: string): string {
  return slugifyText(title, PRODUCT_SLUG_RULES);
}

/** Кандидат адреса: `1` → base, `2` → `base-2`, `3` → `base-3` … всегда ≤ 120 символов. */
export function withSlugSuffix(base: string, attempt: number): string {
  return withSuffix(base, attempt, PRODUCT_SLUG_RULES);
}

/** Случайный хвост для последней попытки: `withSlugTail('pled', 'a1b2c3')` → `pled-a1b2c3`. */
export function withSlugTail(base: string, tail: string): string {
  return withTail(base, tail, PRODUCT_SLUG_RULES);
}

export const MAX_PRODUCT_IMAGES = 10;
export const MAX_PRODUCT_VARIANTS = 20;
export const MAX_VARIANTS_PER_ORDER_ITEM = 10;

