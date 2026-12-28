import { z } from 'zod';
import { MAX_COLLECTION_ITEMS } from '../../domain/collection.entity.js';

/** Адрес подборки — как у товара: латиница, цифры, дефис, 3–120 символов. */
const collectionSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{3,120}$/, { message: 'Адрес: латиница, цифры и дефис, 3–120 символов' });

/** Создание подборки (`POST /admin/collections`). */
export const createCollectionSchema = z.object({
  /** Необязателен: без него `editorial` строит адрес из `title` (транслит, 3–120, `-2` при занятости). */
  slug: collectionSlugSchema.optional(),
  title: z.string().trim().min(3, { message: 'Название: минимум 3 символа' }).max(120),
  description: z.string().trim().max(2000).default(''),
  isSponsored: z.boolean().optional(),
  position: z.number().int().min(0).max(10_000).optional(),
  /** Автор-куратор подборки (`PUB-16`): подпись на странице подборки. */
  curatorName: z.string().trim().max(120).nullable().optional(),
});

export type CreateCollectionBody = z.infer<typeof createCollectionSchema>;

/** Правка текстов и места в списке; `slug` не меняется. */
export const updateCollectionSchema = z
  .object({
    title: z.string().trim().min(3, { message: 'Название: минимум 3 символа' }).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    isSponsored: z.boolean().optional(),
    position: z.number().int().min(0).max(10_000).optional(),
    curatorName: z.string().trim().max(120).nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'Нет полей для изменения' });

export type UpdateCollectionBody = z.infer<typeof updateCollectionSchema>;

/** Состав подборки: до 24 товаров, порядок массива = порядок на витрине. */
export const collectionItemsSchema = z.object({
  productIds: z
    .array(z.string().trim().min(1).max(64))
    .max(MAX_COLLECTION_ITEMS, { message: `В подборке не больше ${MAX_COLLECTION_ITEMS} товаров` }),
});

export type CollectionItemsBody = z.infer<typeof collectionItemsSchema>;