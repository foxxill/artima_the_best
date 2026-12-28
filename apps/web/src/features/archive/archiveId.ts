import { idFromSlugId } from '../../lib/slugId';

/**
 * Разбор адреса архивной страницы `/archive/{slug}-{id}` (этап 2.5, `PUB-30`).
 * `id` товара — UUID в хвосте: `slug` может содержать дефисы, поэтому ищем UUID регуляркой.
 */
export function parseArchiveId(param: string): string | null {
  return idFromSlugId(param);
}
