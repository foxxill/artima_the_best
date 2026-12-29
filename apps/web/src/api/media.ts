import { apiRequest } from './client';

export interface UploadIntent {
  readonly mediaId: string;
  readonly uploadUrl: string;
  readonly expiresAt: string;
  readonly maxBytes: number;
}

export interface CompletedMedia {
  readonly id: string;
  readonly status: 'READY';
  readonly width: number;
  readonly height: number;
  readonly urls: { readonly full: string; readonly card: string; readonly thumb: string };
}

/** Фото, привязанное к форме товара. `mediaId` уходит на сервер. */
export interface UploadedImage {
  readonly mediaId: string;
  readonly url: string;
  readonly thumbUrl: string;
  readonly width: number;
  readonly height: number;
}

/** Должно совпадать с `MAX_PRODUCT_IMAGES` в API (MVP §6.3). */
export const MAX_PRODUCT_IMAGES = 10;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;

export function isAllowedImageType(type: string): boolean {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);
}

export function requestUploadIntent(
  contentType: string,
  sizeBytes: number,
  purpose: 'PRODUCT' | 'SEARCH_REFERENCE' = 'PRODUCT',
): Promise<UploadIntent> {
  return apiRequest<UploadIntent>('/media/uploads', {
    method: 'POST',
    body: JSON.stringify({ contentType, sizeBytes, purpose }),
  });
}

export function completeUpload(mediaId: string): Promise<CompletedMedia> {
  return apiRequest<CompletedMedia>(`/media/${encodeURIComponent(mediaId)}/complete`, {
    method: 'POST',
  });
}

/**
 * Удаление файла продавцом. Привязанный к товару файл API не удалит:
 * `409 MEDIA_IN_USE` — сначала уберите фото из сохранённой галереи.
 */
export function deleteMedia(mediaId: string): Promise<void> {
  return apiRequest<void>(`/media/${encodeURIComponent(mediaId)}`, { method: 'DELETE' });
}

/**
 * Три шага baseline §11.2: intent → PUT напрямую в S3/MinIO → complete.
 * Файл не идёт через API, поэтому фото не нагружают backend и не упираются
 * в лимит тела запроса Nest.
 */
export async function uploadImage(file: File): Promise<UploadedImage> {
  if (!isAllowedImageType(file.type)) {
    throw new Error('Поддерживаются JPEG, PNG, WebP и AVIF');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Файл больше 10 МБ');
  }

  const intent = await requestUploadIntent(file.type, file.size);

  const response = await fetch(intent.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': file.type },
    body: file,
  });
  if (!response.ok) {
    throw new Error(`Не удалось загрузить файл (${response.status})`);
  }

  const completed = await completeUpload(intent.mediaId);
  return {
    mediaId: completed.id,
    url: completed.urls.full,
    thumbUrl: completed.urls.thumb,
    width: completed.width,
    height: completed.height,
  };
}

/**
 * Приватный референс визуального поиска (`AI-F05`, этап 5.2): та же двухфазная
 * загрузка, но с `purpose: SEARCH_REFERENCE` — файл не получает публичных URL,
 * а подтверждение и разбор делает `POST /api/search/image`.
 */
export async function uploadReferenceImage(file: File): Promise<string> {
  if (!isAllowedImageType(file.type)) {
    throw new Error('Поддерживаются JPEG, PNG, WebP и AVIF');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Файл больше 10 МБ');
  }

  const intent = await requestUploadIntent(file.type, file.size, 'SEARCH_REFERENCE');
  const response = await fetch(intent.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': file.type },
    body: file,
  });
  if (!response.ok) {
    throw new Error(`Не удалось загрузить файл (${response.status})`);
  }
  return intent.mediaId;
}
