export type MediaStatus = 'PENDING' | 'UPLOADED' | 'READY' | 'FAILED' | 'DELETED';
/**
 * Назначение файла: `PRODUCT` — публичные фото товаров, брендов и заявок;
 * `SEARCH_REFERENCE` — приватный референс визуального поиска (этап 5.2):
 * производные не раздаются публично и живут до TTL референса.
 */
export type MediaPurpose = 'PRODUCT' | 'SEARCH_REFERENCE';
export type MediaDerivativeKind = 'full' | 'card' | 'thumb';

/** Порядок важен: `full` — публичный оригинал, с него берётся публичный URL товара. */
export const MEDIA_DERIVATIVE_KINDS = ['full', 'card', 'thumb'] as const;

/** Форматы, которые принимает `sharp` и которые мы готовы перекодировать в webp. */
export const ALLOWED_IMAGE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export type AllowedImageContentType = (typeof ALLOWED_IMAGE_CONTENT_TYPES)[number];

export interface MediaDerivative {
  readonly kind: MediaDerivativeKind;
  readonly storageKey: string;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
}

export interface MediaAsset {
  readonly id: string;
  readonly ownerUserId: string;
  readonly purpose: MediaPurpose;
  readonly bucket: string;
  readonly storageKey: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly width: number | null;
  readonly height: number | null;
  /** SHA-256 перекодированного файла: по нему ловятся дубликаты фото (этап 2.2). */
  readonly checksumSha256: string | null;
  readonly status: MediaStatus;
  readonly derivatives: readonly MediaDerivative[];
  readonly createdAt: Date;
}

/** Факты файла для автопроверки карточки: размеры и хеш содержимого. */
export interface MediaImageFacts {
  readonly width: number;
  readonly height: number;
  readonly checksumSha256: string | null;
}

/** Готовый файл: то, что нужно карточке товара. */
export interface CompletedMedia {
  readonly id: string;
  readonly status: 'READY';
  readonly width: number;
  readonly height: number;
  readonly urls: Readonly<Record<MediaDerivativeKind, string>>;
}

/**
 * Готовый приватный файл референса (этап 5.2): публичных URL нет — файл
 * читает только `search` через `MediaService.readReference`.
 */
export interface CompletedReferenceMedia {
  readonly id: string;
  readonly status: 'READY';
  readonly width: number;
  readonly height: number;
}

/** Байты приватного файла референса для анализа изображения. */
export interface ReferenceImage {
  readonly id: string;
  readonly body: Buffer;
  readonly width: number;
  readonly height: number;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

export interface UploadIntent {
  readonly mediaId: string;
  readonly uploadUrl: string;
  readonly expiresAt: Date;
  readonly maxBytes: number;
}

/** Публичные URL одного файла: облегчённые проекции для сетки и миниатюр. */
export type MediaPublicUrls = Readonly<Record<MediaDerivativeKind, string>>;

/** Владелец использования файла. Строка владельца живёт в чужом модуле. */
export type MediaOwnerType = 'PRODUCT' | 'SHOP' | 'APPLICATION' | 'SEARCH_REFERENCE';

export interface MediaUsage {
  readonly mediaId: string;
  readonly ownerUserId: string;
  readonly ownerType: MediaOwnerType;
  readonly ownerId: string;
}
