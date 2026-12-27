import { z } from 'zod';
import { USER_COLLECTION_LIMITS } from '../../domain/user-collection.entity.js';

/** `trim` до проверки длины: пробелы по краям не считаются содержимым. */
const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

/** Пустая строка описания — «не заполнено» (`null`); `PATCH` с `null` очищает. */
const description = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().max(500, 'Описание не длиннее 500 символов'))
  .transform((value) => (value.length === 0 ? null : value))
  .nullable()
  .optional();

export const createUserCollectionSchema = z.object({
  title: trimmed(1, 80),
  description,
});

export const updateUserCollectionSchema = z
  .object({
    title: trimmed(1, 80).optional(),
    description,
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно хотя бы одно поле',
  });

export const replaceUserCollectionItemsSchema = z.object({
  productIds: z
    .array(z.string().min(1))
    .max(
      USER_COLLECTION_LIMITS.items,
      `В коллекции не может быть больше ${USER_COLLECTION_LIMITS.items} товаров`,
    ),
});

export type CreateUserCollectionBody = z.infer<typeof createUserCollectionSchema>;
export type UpdateUserCollectionBody = z.infer<typeof updateUserCollectionSchema>;
export type ReplaceUserCollectionItemsBody = z.infer<typeof replaceUserCollectionItemsSchema>;
