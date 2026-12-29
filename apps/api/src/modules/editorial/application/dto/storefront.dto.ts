import { z } from 'zod';
import { MAX_SLOT_TITLE_LENGTH, MAX_STOREFRONT_SLOTS } from '../../domain/storefront.entity.js';

const targetIdSchema = z.string().trim().min(1).max(120);

/** Слот в теле `PUT /api/admin/storefronts/:place`: порядок массива = порядок блоков. */
const slotSchema = z.object({
  /** Источник: `EDITORIAL` по умолчанию; `PROMO`/`AUTO` отклоняет сервис (`SLOT_SOURCE_INVALID`). */
  source: z.enum(['EDITORIAL', 'PROMO', 'AUTO']).default('EDITORIAL'),
  targetType: z.enum(['COLLECTION', 'PRODUCT', 'BRAND', 'CATEGORY']),
  targetId: targetIdSchema,
  title: z.string().trim().max(MAX_SLOT_TITLE_LENGTH).nullable().optional(),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
});

/** Полная замена слотов места (`ADM-27`, этап 4.6). */
export const storefrontSlotsSchema = z.object({
  slots: z
    .array(slotSchema)
    .max(MAX_STOREFRONT_SLOTS, { message: `В месте не больше ${MAX_STOREFRONT_SLOTS} слотов` }),
});

export type StorefrontSlotsBody = z.infer<typeof storefrontSlotsSchema>;
