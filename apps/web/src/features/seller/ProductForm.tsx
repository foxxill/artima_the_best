import { useFieldArray, useForm } from 'react-hook-form';
import { useState } from 'react';
import { z } from 'zod';
import { MAX_PRODUCT_IMAGES, type UploadedImage } from '../../api/media';
import type { CreateProductInput } from '../../api/types';
import { parseRubles } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { flattenCategories } from '../catalog/categories';
import { useCategories } from '../catalog/queries';
import { ImageUploader } from './ImageUploader';
import { useCreateProduct } from './queries';

interface VariantValues {
  title: string;
  priceRub: string;
  stockQty: string;
  unlimited: boolean;
}

interface ProductFormValues {
  categoryId: string;
  slug: string;
  title: string;
  description: string;
  materials: string;
  tags: string;
  imageUrls: string;
  leadTimeDays: string;
  variants: VariantValues[];
}

const baseSchema = z.object({
  categoryId: z.string().min(1, 'Выберите категорию'),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{3,120}$/, 'Slug: 3–120 символов, латиница, цифры и дефис'),
  title: z.string().trim().min(3, 'Название от 3 символов').max(160),
  description: z.string().trim().min(10, 'Описание от 10 символов').max(5000),
  materials: z.string(),
  tags: z.string(),
  imageUrls: z.string(),
  leadTimeDays: z.string(),
});

const EMPTY_FORM: ProductFormValues = {
  categoryId: '',
  slug: '',
  title: '',
  description: '',
  materials: '',
  tags: '',
  imageUrls: '',
  leadTimeDays: '',
  variants: [{ title: '', priceRub: '', stockQty: '', unlimited: true }],
};

export function ProductForm() {
  const categories = useCategories();
  const createProduct = useCreateProduct();
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [images, setImages] = useState<UploadedImage[]>([]);

  const { register, handleSubmit, control, reset, formState } = useForm<ProductFormValues>({
    defaultValues: EMPTY_FORM,
  });
  const variants = useFieldArray({ control, name: 'variants' });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    setSaved(false);

    const parsed = baseSchema.safeParse(values);
    if (!parsed.success) {
      setError(new Error(parsed.error.issues[0]?.message ?? 'Проверьте поля'));
      return;
    }

    const variantError = validateVariants(values.variants);
    if (variantError) {
      setError(new Error(variantError));
      return;
    }

    const leadTimeDays = parseLeadTime(values.leadTimeDays);
    if (leadTimeDays === INVALID_LEAD_TIME) {
      setError(new Error('Срок изготовления: целое число от 0 до 60'));
      return;
    }

    const imageUrls = toLines(values.imageUrls);
    if (imageUrls.length + images.length > MAX_PRODUCT_IMAGES) {
      setError(new Error(`Фотографий не больше ${MAX_PRODUCT_IMAGES}`));
      return;
    }
    const badUrl = imageUrls.find((url) => !z.httpUrl().safeParse(url).success);
    if (badUrl) {
      setError(new Error(`Ссылка на фото некорректна: ${badUrl}`));
      return;
    }

    const materials = toCommaList(values.materials);
    const tags = toCommaList(values.tags);
    if (materials.length > 20 || tags.length > 20) {
      setError(new Error('Материалов и тегов — не больше 20'));
      return;
    }

    const payloadVariants: CreateProductInput['variants'] = values.variants.map(
      (variant, index) => ({
        title: variant.title.trim(),
        priceMinor: parseRubles(variant.priceRub) ?? 0,
        stockQty: variant.unlimited ? null : Number.parseInt(variant.stockQty, 10),
        isDefault: index === 0,
      }),
    );

    try {
      await createProduct.mutateAsync({
        categoryId: parsed.data.categoryId,
        slug: parsed.data.slug,
        title: parsed.data.title,
        description: parsed.data.description,
        materials,
        tags,
        imageUrls,
        imageMediaIds: images.map((image) => image.mediaId),
        leadTimeDays,
        variants: payloadVariants,
      });
      reset(EMPTY_FORM);
      setImages([]);
      setSaved(true);
    } catch (submitError) {
      setError(submitError);
    }
  });

  if (categories.isPending) {
    return <PageLoading />;
  }
  if (categories.error) {
    return <ErrorBox error={categories.error} />;
  }

  const options = flattenCategories(categories.data ?? []);

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-stone-200 bg-white p-6">
      <h2 className="text-lg font-semibold">Новый товар</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          Категория
          <select
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            {...register('categoryId')}
          >
            <option value="">— выберите —</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {`${'— '.repeat(option.depth)}${option.name}`}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm">
          Slug
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="pled-krupnoy-vyazki"
            {...register('slug')}
          />
        </label>

        <label className="block text-sm">
          Название
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="Плед крупной вязки"
            {...register('title')}
          />
        </label>

        <label className="block text-sm sm:col-span-2">
          Описание
          <textarea
            rows={4}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="Материал, размеры, особенности ухода"
            {...register('description')}
          />
        </label>

        <label className="block text-sm">
          Материалы (через запятую)
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="шерсть, хлопок"
            {...register('materials')}
          />
        </label>

        <label className="block text-sm">
          Теги (через запятую)
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="уют, зима"
            {...register('tags')}
          />
        </label>

        <label className="block text-sm sm:col-span-2">
          Фото — загрузите файлы (до {MAX_PRODUCT_IMAGES}) или вставьте ссылки
          <div className="mt-2">
            <ImageUploader
              images={images}
              disabled={createProduct.isPending}
              onChange={setImages}
            />
          </div>
          <textarea
            rows={2}
            className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="https://example.com/photo.jpg — по одной в строке"
            {...register('imageUrls')}
          />
        </label>

        <label className="block text-sm">
          Срок изготовления, дней
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="пусто — сразу в наличии"
            inputMode="numeric"
            {...register('leadTimeDays')}
          />
        </label>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
            Варианты
          </h3>
          <button
            type="button"
            onClick={() =>
              variants.append({ title: '', priceRub: '', stockQty: '', unlimited: true })
            }
            className="rounded-md border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100"
          >
            + Вариант
          </button>
        </div>

        {variants.fields.map((field, index) => (
          <div
            key={field.id}
            className="grid gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3 sm:grid-cols-[1fr_140px_140px_auto]"
          >
            <label className="block text-sm">
              Название
              <input
                className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1"
                placeholder={index === 0 ? 'Основной вариант' : 'Например: бежевый'}
                {...register(`variants.${index}.title`)}
              />
            </label>
            <label className="block text-sm">
              Цена, ₽
              <input
                className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1"
                inputMode="decimal"
                {...register(`variants.${index}.priceRub`)}
              />
            </label>
            <label className="block text-sm">
              Остаток
              <input
                className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1 disabled:opacity-40"
                inputMode="numeric"
                disabled={field.unlimited}
                {...register(`variants.${index}.stockQty`)}
              />
            </label>
            <div className="flex items-end gap-2 pb-1 text-sm">
              <label className="flex items-center gap-1">
                <input type="checkbox" {...register(`variants.${index}.unlimited`)} />
                безлимит
              </label>
              {variants.fields.length > 1 ? (
                <button
                  type="button"
                  onClick={() => variants.remove(index)}
                  className="rounded-md border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                >
                  удалить
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </section>

      {error ? <ErrorBox error={error} /> : null}
      {saved ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Товар создан черновиком. Опубликуйте его в списке ниже.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={createProduct.isPending || formState.isSubmitting}
        className="rounded-md bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700 disabled:opacity-50"
      >
        {createProduct.isPending ? 'Создаём…' : 'Создать черновик'}
      </button>
    </form>
  );
}

const INVALID_LEAD_TIME = 'invalid' as const;

function parseLeadTime(value: string): number | null | typeof INVALID_LEAD_TIME {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 60) {
    return INVALID_LEAD_TIME;
  }
  return parsed;
}

function toCommaList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function toLines(value: string): string[] {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function validateVariants(items: readonly VariantValues[]): string | null {
  if (items.length === 0) {
    return 'Нужен хотя бы один вариант';
  }

  for (const [index, variant] of items.entries()) {
    if (variant.title.trim().length === 0) {
      return `Вариант ${index + 1}: укажите название`;
    }

    const priceMinor = parseRubles(variant.priceRub);
    if (priceMinor === null || priceMinor < 1) {
      return `Вариант ${index + 1}: цена должна быть больше нуля`;
    }

    if (!variant.unlimited) {
      const qty = Number.parseInt(variant.stockQty, 10);
      if (!Number.isInteger(qty) || qty < 0) {
        return `Вариант ${index + 1}: остаток — целое число ≥ 0 или «безлимит»`;
      }
    }
  }

  return null;
}
