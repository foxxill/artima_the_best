/** Тот же формат, что проверяет `Product_slug_format_chk`: 3–120 символов, латиница, цифры, дефис. */
const PRODUCT_SLUG_PATTERN = /^[a-z0-9-]{3,120}$/;

export function normalizeProductSlug(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidProductSlug(value: string): boolean {
  return PRODUCT_SLUG_PATTERN.test(value);
}

export const MAX_PRODUCT_IMAGES = 10;
export const MAX_PRODUCT_VARIANTS = 20;
export const MAX_VARIANTS_PER_ORDER_ITEM = 10;
