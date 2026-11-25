import { z } from 'zod';
import { ALLOWED_IMAGE_CONTENT_TYPES } from '../../domain/media.entity.js';

/**
 * Клиент сообщает только заявленный тип и размер: по ним выдаётся presigned URL
 * и отсекается заведомо большой файл. Реальный формат всё равно проверяет `sharp`.
 */
export const uploadIntentSchema = z.object({
  contentType: z.enum(ALLOWED_IMAGE_CONTENT_TYPES),
  sizeBytes: z.number().int().min(1).max(50_000_000),
});

export type UploadIntentBody = z.infer<typeof uploadIntentSchema>;
