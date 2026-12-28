/**
 * Разбор адресов вида `{slug}-{id}`: `id` — UUID в хвосте, `slug` может содержать
 * дефисы. Общий разбор для `/p/{slug}-{id}` и `/archive/{slug}-{id}`.
 */
const UUID_TAIL = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export interface SlugId {
  readonly slug: string;
  readonly id: string;
}

/** `{slug}-{id}` → `{ slug, id }`; без UUID в хвосте и без slug — `null`. */
export function parseSlugId(param: string): SlugId | null {
  const match = UUID_TAIL.exec(param);
  const id = match?.[1]?.toLowerCase();
  if (!match || !id) {
    return null;
  }
  // Дефис перед UUID — разделитель, в slug не входит.
  const slug = match.index > 0 ? param.slice(0, match.index - 1) : '';
  return slug.length > 0 ? { slug, id } : null;
}

/** `id` товара из адреса `{slug}-{id}`: архивной и продуктовой страницам нужен только он. */
export function idFromSlugId(param: string): string | null {
  const match = UUID_TAIL.exec(param);
  return match?.[1] ? match[1].toLowerCase() : null;
}