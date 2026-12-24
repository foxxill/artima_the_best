import { z } from 'zod';

/** Тот же формат, что проверяет `Shop_slug_format_chk` (MVP §9.2). */
const SHOP_SLUG_PATTERN = /^[a-z0-9-]{3,60}$/;

const shopSlugSchema = z
  .string()
  .min(3)
  .max(60)
  .transform((value) => value.trim().toLowerCase())
  .refine((value) => SHOP_SLUG_PATTERN.test(value), {
    message: 'Адрес: 3–60 символов, латиница, цифры и дефис',
  });

export const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

/** Необязательный текст: пустая строка очищает поле, иначе длина в пределах min–max. */
const clearableText = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length === 0 || (value.length >= min && value.length <= max), {
      message: `От ${min} до ${max} символов`,
    })
    .transform((value) => (value.length === 0 ? null : value));

/** Пустая строка превращается в `null`: в БД «нет описания» — это NULL, а не `''`. */
const optionalText = (max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(max))
    .transform((value) => (value.length === 0 ? null : value));

export const createShopSchema = z.object({
  name: trimmed(2, 100),
  /** Необязателен: без него `shops` строит адрес из `name` (транслит, 3–60, `-2` при занятости). */
  slug: shopSlugSchema.optional(),
  description: optionalText(2000).optional(),
  city: optionalText(100).optional(),
  logoUrl: z.httpUrl().max(500).optional(),
  contactPhone: optionalText(30).optional(),
  pickupAddress: optionalText(300).optional(),
  shippingPriceMinor: z.number().int().min(0).max(100_000_000).default(0),
  pickupAvailable: z.boolean().default(true),
});

export type CreateShopBody = z.infer<typeof createShopSchema>;

export const updateShopSchema = z
  .object({
    name: trimmed(2, 100).optional(),
    description: optionalText(2000).nullable().optional(),
    /** Пространство бренда: публичные поля витрины (этап 5 «Демо v1»). */
    story: optionalText(4000).nullable().optional(),
    specialization: optionalText(200).nullable().optional(),
    productionInfo: optionalText(4000).nullable().optional(),
    productionTerms: optionalText(2000).nullable().optional(),
    websiteUrl: z.httpUrl().max(500).nullable().optional(),
    coverUrl: z.httpUrl().max(500).nullable().optional(),
    /** Файлы `media`: URL витрины сервер берёт из них, клиентский URL не нужен. */
    logoMediaId: z.string().trim().min(1).max(64).optional(),
    coverMediaId: z.string().trim().min(1).max(64).optional(),
    socialLinks: z.array(z.httpUrl().max(500)).max(10).optional(),
    city: optionalText(100).nullable().optional(),
    logoUrl: z.httpUrl().max(500).nullable().optional(),
    contactPhone: optionalText(30).nullable().optional(),
    pickupAddress: optionalText(300).nullable().optional(),
    returnPolicy: clearableText(20, 2000).nullable().optional(),
    shippingPriceMinor: z.number().int().min(0).max(100_000_000).optional(),
    pickupAvailable: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно хотя бы одно поле',
  });

export type UpdateShopBody = z.infer<typeof updateShopSchema>;
