import { z } from 'zod';
import {
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_SLUG_LENGTH,
  MAX_PRODUCT_VARIANTS,
  isValidProductSlug,
  normalizeProductSlug,
} from '../../domain/slug.js';

const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

/** Петлевые хосты, которые `z.httpUrl()` считает невалидными из-за отсутствия точки. */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Абсолютный http(s)-URL изображения. Своя проверка вместо `z.httpUrl()`: тот требует
 * точку в домене и отвергает `localhost`, а на нём живёт демо-статика фронтенда
 * (`apps/web/public/design`, см. `docs/DEMO.md`). Относительные пути и прочие схемы — нельзя.
 */
const imageUrl = z
  .string()
  .max(500)
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
        return url.hostname.includes('.') || LOOPBACK_HOSTS.has(url.hostname);
      } catch {
        return false;
      }
    },
    { message: 'Некорректный URL изображения: нужен абсолютный http(s)-адрес' },
  );

export const productSlugSchema = z
  .string()
  .min(3)
  .max(MAX_PRODUCT_SLUG_LENGTH)
  .transform(normalizeProductSlug)
  .refine(isValidProductSlug, {
    message: 'Адрес: 3–120 символов, латиница, цифры и дефис',
  });

const variantSchema = z.object({
  title: trimmed(1, 80),
  priceMinor: z.number().int().min(1).max(100_000_000),
  /** `null` — изготовление на заказ (безлимит). */
  stockQty: z.number().int().min(0).max(1_000_000).nullable().default(null),
  attributes: z.record(z.string().max(40), z.string().max(80)).default({}),
  /** Оси варианта (этап 2.4): форму и лимиты проверяет домен `variant-axes`. */
  axisValues: z.record(z.string().max(40), z.string().max(60)).default({}),
  /** SKU бренда: `null`/пусто — не задан. */
  sku: z.string().max(40).nullable().optional(),
  /** Фото варианта — файл `media` из галереи товара. */
  imageMediaId: z.uuid().nullable().optional(),
  isDefault: z.boolean().optional(),
  leadTimeDays: z.number().int().min(0).max(60).nullable().optional(),
});

/**
 * Характеристики товара (этап 1.2): ключ — код определения категории, значение — форма
 * по типу (`string`, `string[]`, `number`, `boolean`, `{ length, width, height }`).
 * Семантику проверяет домен (`ProductAttributes`) по словарю категории.
 */
const attributesSchema = z.record(z.string().max(60), z.unknown());

/** Режим наличия (этап 2.1): состав полей режима проверяет домен `availability`. */
export const availabilityModeSchema = z.enum([
  'IN_STOCK',
  'MADE_TO_ORDER',
  'PREORDER',
  'ONE_OF_A_KIND',
  'LIMITED_EDITION',
]);

/** ISO-8601 со временной зоной: сравниваем момент времени, а не строку. */
const isoDateTime = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Нужна дата в формате ISO-8601');

/** Поля режима наличия: часть допустимых сочетаний отсекает домен, а не zod. */
const availabilityShape = {
  productionDaysMin: z.number().int().min(1).max(365).nullable().optional(),
  productionDaysMax: z.number().int().min(1).max(365).nullable().optional(),
  preorderShipDate: isoDateTime.nullable().optional(),
  editionSize: z.number().int().min(1).max(100_000).nullable().optional(),
  editionNumber: z.number().int().min(1).max(100_000).nullable().optional(),
};

export const createProductSchema = z
  .object({
    categoryId: z.uuid(),
    /** Необязателен: без него `catalog` строит адрес из `title` (транслит, `-2` при занятости). */
    slug: productSlugSchema.optional(),
    title: trimmed(3, 160),
    description: trimmed(10, 5000),
    materials: z.array(trimmed(1, 60)).max(20).default([]),
    tags: z.array(trimmed(1, 40)).max(20).default([]),
    imageUrls: z.array(imageUrl).max(MAX_PRODUCT_IMAGES).default([]),
    /** Загруженные файлы (`media`): идут в галерее перед внешними ссылками. */
    imageMediaIds: z.array(z.uuid()).max(MAX_PRODUCT_IMAGES).default([]),
    leadTimeDays: z.number().int().min(0).max(60).nullable().optional(),
    /** Наличие и сроки (этап 2.1): без поля — «в наличии». */
    availabilityMode: availabilityModeSchema.optional(),
    ...availabilityShape,
    /** Черновик можно сохранить неполным: обязательность проверяется при публикации. */
    attributes: attributesSchema.optional(),
    variants: z.array(variantSchema).min(1).max(MAX_PRODUCT_VARIANTS),
  })
  .superRefine((value, context) => {
    if (value.imageUrls.length + value.imageMediaIds.length > MAX_PRODUCT_IMAGES) {
      context.addIssue({
        code: 'custom',
        path: ['imageMediaIds'],
        message: `Фотографий не больше ${MAX_PRODUCT_IMAGES}`,
      });
    }

    const markedDefault = value.variants.filter((variant) => variant.isDefault === true).length;
    if (markedDefault > 1) {
      context.addIssue({
        code: 'custom',
        path: ['variants'],
        message: 'Вариант по умолчанию может быть только один',
      });
    }

    const titles = new Set<string>();
    for (const variant of value.variants) {
      const key = variant.title.toLowerCase();
      if (titles.has(key)) {
        context.addIssue({
          code: 'custom',
          path: ['variants'],
          message: `Повтор названия варианта: ${variant.title}`,
        });
      }
      titles.add(key);
    }
  });

export type CreateProductBody = z.infer<typeof createProductSchema>;
export type CreateVariantBody = CreateProductBody['variants'][number];

const updateVariantSchema = z.object({
  /** `id` — существующий вариант; без `id` создаётся новый. */
  id: z.uuid().optional(),
  title: trimmed(1, 80),
  priceMinor: z.number().int().min(1).max(100_000_000),
  /** Опущено — остаток не меняется; `null` — безлимит (MTO). */
  stockQty: z.number().int().min(0).max(1_000_000).nullable().optional(),
  attributes: z.record(z.string().max(40), z.string().max(80)).default({}),
  /** Оси варианта (этап 2.4): форму и лимиты проверяет домен `variant-axes`. */
  axisValues: z.record(z.string().max(40), z.string().max(60)).default({}),
  /** SKU бренда: `null`/пусто — не задан. */
  sku: z.string().max(40).nullable().optional(),
  /** Фото варианта — файл `media` из галереи товара. */
  imageMediaId: z.uuid().nullable().optional(),
  isDefault: z.boolean().optional(),
  leadTimeDays: z.number().int().min(0).max(60).nullable().optional(),
});

export const updateProductSchema = z
  .object({
    categoryId: z.uuid().optional(),
    title: trimmed(3, 160).optional(),
    description: trimmed(10, 5000).optional(),
    materials: z.array(trimmed(1, 60)).max(20).optional(),
    tags: z.array(trimmed(1, 40)).max(20).optional(),
    /** Любое из полей галереи заменяет её целиком (media → внешние ссылки). */
    imageUrls: z.array(imageUrl).max(MAX_PRODUCT_IMAGES).optional(),
    imageMediaIds: z.array(z.uuid()).max(MAX_PRODUCT_IMAGES).optional(),
    leadTimeDays: z.number().int().min(0).max(60).nullable().optional(),
    /** Наличие и сроки (этап 2.1): `undefined` — не меняем. */
    availabilityMode: availabilityModeSchema.optional(),
    ...availabilityShape,
    /** Полная замена значений характеристик: `{}` очищает, отсутствие поля — не меняет. */
    attributes: attributesSchema.optional(),
    /** Полная замена активного набора: отсутствующие варианты деактивируются. */
    variants: z.array(updateVariantSchema).min(1).max(MAX_PRODUCT_VARIANTS).optional(),
  })
  .superRefine((value, context) => {
    if (Object.keys(value).length === 0) {
      context.addIssue({ code: 'custom', message: 'Нужно хотя бы одно поле' });
    }
    if ((value.imageUrls?.length ?? 0) + (value.imageMediaIds?.length ?? 0) > MAX_PRODUCT_IMAGES) {
      context.addIssue({
        code: 'custom',
        path: ['imageMediaIds'],
        message: `Фотографий не больше ${MAX_PRODUCT_IMAGES}`,
      });
    }
    if (value.variants) {
      const markedDefault = value.variants.filter((variant) => variant.isDefault === true).length;
      if (markedDefault > 1) {
        context.addIssue({
          code: 'custom',
          path: ['variants'],
          message: 'Вариант по умолчанию может быть только один',
        });
      }

      const titles = new Set<string>();
      const ids = new Set<string>();
      for (const variant of value.variants) {
        const key = variant.title.toLowerCase();
        if (titles.has(key)) {
          context.addIssue({
            code: 'custom',
            path: ['variants'],
            message: `Повтор названия варианта: ${variant.title}`,
          });
        }
        titles.add(key);

        if (variant.id !== undefined) {
          if (ids.has(variant.id)) {
            context.addIssue({
              code: 'custom',
              path: ['variants'],
              message: 'Один и тот же вариант указан дважды',
            });
          }
          ids.add(variant.id);
        }
      }
    }
  });

export type UpdateProductBody = z.infer<typeof updateProductSchema>;

/** Переключатель видимости: товар остаётся в статусе, но пропадает из витрины. */
export const productVisibilitySchema = z.object({
  isHidden: z.boolean(),
});

export type ProductVisibilityBody = z.infer<typeof productVisibilitySchema>;
