import { z } from 'zod';
import {
  isValidProductSlug,
  normalizeProductSlug,
} from '../../domain/slug.js';

const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

/** Адрес категории — то же правило, что у товара: 3–120 символов, латиница, цифры, дефис. */
export const categorySlugSchema = z
  .string()
  .min(3)
  .max(120)
  .transform(normalizeProductSlug)
  .refine(isValidProductSlug, {
    message: 'Адрес: 3–120 символов, латиница, цифры и дефис',
  });

/** Создание категории (этап 4 «Демо v2»): без `slug` он строится из `name`. */
export const createCategorySchema = z.object({
  name: trimmed(2, 80),
  slug: categorySlugSchema.optional(),
  /** `null` или отсутствие — корневая категория. */
  parentId: z.uuid().nullable().optional(),
  position: z.number().int().min(0).max(9999).optional(),
  /** Видимость раздела на витрине (этап 1.2): скрытая ветка не попадает в меню и таксономию. */
  isActive: z.boolean().optional(),
  /** Тексты страницы категории (`PUB-03`, `ADM-29`). */
  seoTitle: trimmed(1, 120).nullable().optional(),
  seoDescription: trimmed(1, 300).nullable().optional(),
  heroText: trimmed(1, 500).nullable().optional(),
});

export type CreateCategoryBody = z.infer<typeof createCategorySchema>;

/** Правка категории: `slug` не меняется — внешние ссылки и путь на витрине стабильны. */
export const updateCategorySchema = z
  .object({
    name: trimmed(2, 80).optional(),
    /** `null` — перенос в корень. */
    parentId: z.uuid().nullable().optional(),
    position: z.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
    seoTitle: trimmed(1, 120).nullable().optional(),
    seoDescription: trimmed(1, 300).nullable().optional(),
    heroText: trimmed(1, 500).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно хотя бы одно поле',
  });

export type UpdateCategoryBody = z.infer<typeof updateCategorySchema>;