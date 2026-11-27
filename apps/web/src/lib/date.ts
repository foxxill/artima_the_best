const NEW_PRODUCT_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Свежий товар: бейдж NEW на карточке. Будущая дата считается некорректной. */
export function isNewProduct(
  publishedAt: string | Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!publishedAt) {
    return false;
  }
  const date = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  const diff = now.getTime() - date.getTime();
  return diff >= 0 && diff <= NEW_PRODUCT_DAYS * DAY_MS;
}
