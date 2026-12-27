/**
 * Разбор адреса архивной страницы `/archive/{slug}-{id}` (этап 2.5, `PUB-30`).
 * `id` товара — UUID в хвосте: `slug` может содержать дефисы, поэтому ищем UUID регуляркой.
 */
const UUID_TAIL = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function parseArchiveId(param: string): string | null {
  const match = UUID_TAIL.exec(param);
  return match?.[1] ? match[1].toLowerCase() : null;
}
