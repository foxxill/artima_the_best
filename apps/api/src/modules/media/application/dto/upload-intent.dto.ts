import { z } from 'zod';
import { ALLOWED_IMAGE_CONTENT_TYPES } from '../../domain/media.entity.js';

/**
 * Клиент сообщает только заявленный тип и размер: по ним выдаётся presigned URL
 * и отсекается заведомо большой файл. Реальный формат всё равно проверяет `sharp`.
 * `purpose` (этап 5.2): `SEARCH_REFERENCE` — приватный референс визуального поиска,
 * доступен и гостю (по гостевой сессии); `PRODUCT` — фото товара, только со входом.
 */
export const uploadIntentSchema = z.object({
  contentType: z.enum(ALLOWED_IMAGE_CONTENT_TYPES),
  sizeBytes: z.number().int().min(1).max(50_000_000),
  purpose: z.enum(['PRODUCT', 'SEARCH_REFERENCE']).default('PRODUCT'),
});

export type UploadIntentBody = z.infer<typeof uploadIntentSchema>;
