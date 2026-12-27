import { z } from 'zod';
import {
  ATTRIBUTE_CODE_PATTERN,
  ATTRIBUTE_OPTION_SLUG_PATTERN,
} from '../../domain/product-attributes.js';

const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

export const attributeTypeSchema = z.enum([
  'SELECT',
  'MULTISELECT',
  'NUMBER',
  'TEXT',
  'BOOL',
  'DIMENSIONS',
]);

/** Slug опции: тот же формат, что CHECK `AttributeOption_slug_format_chk` (1–60, латиница/цифры/дефис). */
export const attributeOptionSlugSchema = trimmed(1, 60)
  .transform((value) => value.toLowerCase())
  .refine((value) => ATTRIBUTE_OPTION_SLUG_PATTERN.test(value), {
    message: 'Адрес значения: 1–60 символов, латиница, цифры и дефис',
  });

const optionInputSchema = z.object({
  value: trimmed(1, 80),
  /** Без `slug` он строится из `value` транслитом; явный занятый — `409 SLUG_TAKEN`. */
  slug: attributeOptionSlugSchema.optional(),
  synonyms: z.array(trimmed(1, 60)).max(20).default([]),
  position: z.number().int().min(0).max(9999).optional(),
});

/** Создание определения характеристики (этап 1.2, `ADM-29`). `code` и `type` далее неизменяемы. */
export const createAttributeSchema = z.object({
  categoryId: z.uuid(),
  code: trimmed(2, 41).refine((value) => ATTRIBUTE_CODE_PATTERN.test(value), {
    message: 'Код: латиница, цифры, дефис и подчёркивание, начинается с буквы',
  }),
  name: trimmed(2, 80),
  help: trimmed(2, 300).nullable().optional(),
  type: attributeTypeSchema,
  /** Обязательна для `NUMBER` и `DIMENSIONS`, запрещена для остальных (проверяет домен). */
  unit: trimmed(1, 20).nullable().optional(),
  isRequired: z.boolean().default(false),
  isFilterable: z.boolean().default(false),
  includeDescendants: z.boolean().default(true),
  position: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().default(true),
  options: z.array(optionInputSchema).max(100).default([]),
});

export type CreateAttributeBody = z.infer<typeof createAttributeSchema>;

/** Правка определения: `code`, `type` и `categoryId` не меняются — на них ссылаются значения. */
export const updateAttributeSchema = z
  .object({
    name: trimmed(2, 80).optional(),
    help: trimmed(2, 300).nullable().optional(),
    unit: trimmed(1, 20).nullable().optional(),
    isRequired: z.boolean().optional(),
    isFilterable: z.boolean().optional(),
    includeDescendants: z.boolean().optional(),
    position: z.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно хотя бы одно поле',
  });

export type UpdateAttributeBody = z.infer<typeof updateAttributeSchema>;

export const createOptionSchema = z.object({
  value: trimmed(1, 80),
  slug: attributeOptionSlugSchema.optional(),
  synonyms: z.array(trimmed(1, 60)).max(20).default([]),
  position: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().default(true),
});

export type CreateOptionBody = z.infer<typeof createOptionSchema>;

/** Правка значения справочника: `slug` не меняется — на него ссылаются фильтры и API. */
export const updateOptionSchema = z
  .object({
    value: trimmed(1, 80).optional(),
    synonyms: z.array(trimmed(1, 60)).max(20).optional(),
    position: z.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно хотя бы одно поле',
  });

export type UpdateOptionBody = z.infer<typeof updateOptionSchema>;
