import type { MediaDerivativeKind } from './media.entity.js';

/**
 * Ключи в бакете разделены по назначению: исходники приватные, производные
 * раздаются публично. Ключ не содержит id записи, потому что id генерирует Prisma.
 */
export const SOURCE_KEY_PREFIX = 'media/source';
export const PUBLIC_KEY_PREFIX = 'media/public';

export function sourceKey(id: string): string {
  return `${SOURCE_KEY_PREFIX}/${id}`;
}

export function derivativeKey(mediaId: string, kind: MediaDerivativeKind): string {
  return `${PUBLIC_KEY_PREFIX}/${mediaId}/${kind}.webp`;
}
