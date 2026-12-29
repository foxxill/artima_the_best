import type { MediaDerivativeKind } from './media.entity.js';

/**
 * Ключи в бакете разделены по назначению: исходники приватные, производные
 * раздаются публично. Ключ не содержит id записи, потому что id генерирует Prisma.
 * `media/private/*` — приватные производные референсов визуального поиска
 * (этап 5.2): политика бакета отдаёт публично только `media/public/*`.
 */
export const SOURCE_KEY_PREFIX = 'media/source';
export const PUBLIC_KEY_PREFIX = 'media/public';
export const PRIVATE_KEY_PREFIX = 'media/private';

export function sourceKey(id: string): string {
  return `${SOURCE_KEY_PREFIX}/${id}`;
}

export function derivativeKey(mediaId: string, kind: MediaDerivativeKind): string {
  return `${PUBLIC_KEY_PREFIX}/${mediaId}/${kind}.webp`;
}

/** Приватное производное референса: публично не раздаётся (`media-files` его не отдаёт). */
export function privateDerivativeKey(mediaId: string, kind: MediaDerivativeKind): string {
  return `${PRIVATE_KEY_PREFIX}/${mediaId}/${kind}.webp`;
}
