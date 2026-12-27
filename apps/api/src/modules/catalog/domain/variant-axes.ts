import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

/** Оси варианта (этап 2.4): не больше трёх осей на товар. */
export const MAX_VARIANT_AXES = 3;
const MAX_AXIS_NAME = 40;
const MAX_AXIS_VALUE = 60;
const MAX_SKU_LENGTH = 40;

/** Оси варианта: `{ "Цвет": "Белый", "Размер": "130×170" }`. */
export type VariantAxes = Readonly<Record<string, string>>;

/** SKU после нормализации: пустая строка и пробелы → `null`. */
export function normalizeVariantSku(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const sku = raw.trim();
  if (sku.length === 0) return null;
  if (sku.length > MAX_SKU_LENGTH) {
    throw DomainError.validation('VALIDATION_ERROR', `SKU: не длиннее ${MAX_SKU_LENGTH} символов`);
  }
  return sku;
}

/**
 * Чистит пробелы, проверяет форму осей: имя 1–40 символов, значение 1–60 символов,
 * не больше `MAX_VARIANT_AXES` осей, имена не повторяются.
 */
export function normalizeVariantAxes(raw: VariantAxes | undefined): Record<string, string> {
  const entries = Object.entries(raw ?? {});
  if (entries.length > MAX_VARIANT_AXES) {
    throw DomainError.validation('VALIDATION_ERROR', `Осей у варианта не больше ${MAX_VARIANT_AXES}`);
  }
  const result: Record<string, string> = {};
  for (const [rawName, rawValue] of entries) {
    const name = rawName.trim();
    const value = String(rawValue ?? '').trim();
    if (name.length === 0 || name.length > MAX_AXIS_NAME) {
      throw DomainError.validation('VALIDATION_ERROR', 'Название оси: от 1 до 40 символов');
    }
    if (value.length === 0 || value.length > MAX_AXIS_VALUE) {
      throw DomainError.validation('VALIDATION_ERROR', `Значение оси «${name}»: от 1 до 60 символов`);
    }
    if (name in result) {
      throw DomainError.validation('VALIDATION_ERROR', `Ось «${name}» указана дважды`);
    }
    result[name] = value;
  }
  return result;
}

/** Ключ комбинации осей: порядок ключей не важен. */
export function axisSignature(axisValues: VariantAxes): string {
  return Object.keys(axisValues)
    .sort()
    .map((name) => `${name}=${axisValues[name]}`)
    .join('|');
}

/**
 * Оси — общая структура товара: либо у всех вариантов пусто, либо у всех один и тот же
 * набор осей, а комбинации не повторяются (иначе `422 VARIANT_CONFLICT`).
 */
export function assertVariantAxes(
  variants: readonly { readonly title: string; readonly axisValues: VariantAxes }[],
): void {
  const first = variants[0];
  if (first === undefined) return;
  const names = Object.keys(first.axisValues).sort();
  const seen = new Set<string>();
  for (const variant of variants) {
    const keys = Object.keys(variant.axisValues).sort();
    if (keys.length !== names.length || keys.some((key, index) => key !== names[index])) {
      throw DomainError.validation(
        'VARIANT_CONFLICT',
        'У всех вариантов должен быть одинаковый набор осей',
        { title: variant.title },
      );
    }
    if (names.length === 0) continue;
    const signature = axisSignature(variant.axisValues);
    if (seen.has(signature)) {
      throw DomainError.validation('VARIANT_CONFLICT', 'Комбинация осей повторяется', {
        title: variant.title,
        axisValues: variant.axisValues,
      });
    }
    seen.add(signature);
  }
}

/** SKU без повторов в запросе (итоговая уникальность в бренде — индекс БД). Регистр учитывается. */
export function assertUniqueVariantSkus(
  variants: readonly { readonly title: string; readonly sku: string | null }[],
): void {
  const seen = new Map<string, string>();
  for (const variant of variants) {
    if (variant.sku === null) continue;
    const owner = seen.get(variant.sku);
    if (owner !== undefined) {
      throw DomainError.conflict('VARIANT_SKU_TAKEN', `SKU уже указан у варианта «${owner}»`, {
        sku: variant.sku,
      });
    }
    seen.set(variant.sku, variant.title);
  }
}

/**
 * Фото варианта — только файл из галереи товара; один файл нельзя отдать двум вариантам.
 * `galleryMediaIds` — `mediaId` файлов, реально входящих в галерею товара.
 */
export function assertVariantImages(
  variants: readonly { readonly title: string; readonly imageMediaId: string | null }[],
  galleryMediaIds: readonly string[],
): void {
  const gallery = new Set(galleryMediaIds);
  const used = new Map<string, string>();
  for (const variant of variants) {
    const mediaId = variant.imageMediaId;
    if (mediaId === null) continue;
    if (!gallery.has(mediaId)) {
      throw DomainError.validation('VARIANT_IMAGE_INVALID', 'Фото варианта не из галереи товара', {
        mediaId,
        title: variant.title,
      });
    }
    const owner = used.get(mediaId);
    if (owner !== undefined) {
      throw DomainError.validation('VARIANT_CONFLICT', 'Одно фото нельзя привязать к двум вариантам', {
        mediaId,
        titles: [owner, variant.title],
      });
    }
    used.set(mediaId, variant.title);
  }
}

/**
 * URL фото варианта. Инвариант галереи (`resolveImages`): файлы `media` идут первыми
 * и в том же порядке, что `imageMediaIds`, поэтому индекс файла = индекс URL.
 */
export function variantImageUrl(
  imageMediaIds: readonly string[],
  imageUrls: readonly string[],
  imageMediaId: string | null,
): string | null {
  if (imageMediaId === null) return null;
  const index = imageMediaIds.indexOf(imageMediaId);
  if (index === -1) return null;
  return imageUrls[index] ?? null;
}
