import { z } from 'zod';

/** Срок метки: дата в будущем; без срока сервис берёт `EDITORIAL_SELECTION_TTL_DAYS` (`D-17`). */
const futureDate = z.coerce.date().refine((value) => value.getTime() > Date.now(), {
  message: 'Срок метки должен быть в будущем',
});

const targetIdSchema = z.string().trim().min(1).max(64);

/** Создание метки «Выбор редакции» (`POST /api/admin/selections`, `ADM-26`). */
export const createSelectionSchema = z.object({
  targetType: z.enum(['PRODUCT', 'BRAND']),
  targetId: targetIdSchema,
  /** Подборка, на которую ведёт метка (`CAT-08`); `null` — без ссылки. */
  collectionId: targetIdSchema.nullable().optional(),
  expiresAt: futureDate.optional(),
});

export type CreateSelectionBody = z.infer<typeof createSelectionSchema>;

/** Правка метки: срок и ссылка на подборку; объект метки не меняется. */
export const updateSelectionSchema = z
  .object({
    expiresAt: futureDate.optional(),
    collectionId: targetIdSchema.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'Нет полей для изменения' });

export type UpdateSelectionBody = z.infer<typeof updateSelectionSchema>;
