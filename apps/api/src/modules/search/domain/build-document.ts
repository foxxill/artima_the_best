import type { DocumentSource, DocumentVariant } from './document-source.js';

/**
 * Документ — чистая функция от снимка товара, без обращений к БД (MVP §7.2).
 * Цена, остаток и картинки сюда не входят: правка цены не должна стоить денег.
 * Формат стабилен, потому что от него зависит `sourceHash`.
 */
export function buildDocument(source: DocumentSource): string {
  const lines: string[] = [sentence(source.title)];

  const category = normalize(source.categoryTitle || source.categoryPath);
  if (category.length > 0) {
    lines.push(`Категория: ${category}.`);
  }

  const materials = cleanList(source.materials);
  if (materials.length > 0) {
    lines.push(`Материалы: ${materials.join(', ')}.`);
  }

  const tags = cleanList(source.tags);
  if (tags.length > 0) {
    lines.push(`Теги: ${tags.join(', ')}.`);
  }

  const description = normalize(source.description);
  if (description.length > 0) {
    lines.push(`Описание: ${description}`);
  }

  const variants = source.variants.map(formatVariant).filter((line) => line.length > 0);
  if (variants.length > 0) {
    lines.push(`Варианты: ${variants.join('; ')}.`);
  }

  return lines.filter((line) => line.length > 0).join('\n');
}

/** Пробелы и переводы строк схлопываются: иначе перенос строки в описании менял бы хеш. */
export function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function sentence(value: string): string {
  const text = normalize(value).replace(/[.;]+$/, '');
  return text.length === 0 ? '' : `${text}.`;
}

function cleanList(values: readonly string[]): string[] {
  return values.map(normalize).filter((value) => value.length > 0);
}

function formatVariant(variant: DocumentVariant): string {
  const title = normalize(variant.title);
  const attributes = Object.entries(variant.attributes)
    .map(([key, value]) => [normalize(key), normalize(value)] as const)
    .filter(([key, value]) => key.length > 0 && value.length > 0)
    .map(([key, value]) => `${key}: ${value}`);

  return attributes.length > 0 ? `${title} (${attributes.join(', ')})` : title;
}
