import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import { MAX_PRODUCT_IMAGES, type UploadedImage } from '../../api/media';
import type { CreateProductInput } from '../../api/types';
import { parseRubles } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { flattenCategories } from '../catalog/categories';
import { useCategories } from '../catalog/queries';
import { selectApplicableDefinitions } from '../taxonomy/applicable';
import {
  missingRequiredAttributeNames,
  toAttributeDrafts,
  toAttributesPayload,
  type AttributeDraftValue,
} from '../taxonomy/draft';
import { useTaxonomy } from '../taxonomy/queries';
import { ImageUploader } from './ImageUploader';
import { ProductAvailabilityFields } from './ProductAvailabilityFields';
import { ProductAttributesFields } from './ProductAttributesFields';
import { VariantAxesEditor } from './VariantAxesEditor';
import {
  buildVariantCombos,
  mergeVariantRows,
  toAxisDrafts,
  validateVariantDrafts,
  type AxisDraftInput,
} from './variantAxes';
import {
  emptyAvailabilityForm,
  validateAvailabilityForm,
  type AvailabilityFormValues,
} from './availability';
import { useCreateProduct } from './queries';
import { useToast } from '../../ui/Toaster';

interface VariantValues {
  title: string;
  priceRub: string;
  stockQty: string;
  unlimited: boolean;
  sku: string;
  axisValues: Record<string, string>;
  imageMediaId: string;
}

interface ProductFormValues {
  categoryId: string;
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
  title: z.string().trim().min(3, 'Название от 3 символов').max(160),
  description: z.string().trim().min(10, 'Описание от 10 символов').max(5000),
  materials: z.string(),
  tags: z.string(),
  imageUrls: z.string(),
  leadTimeDays: z.string(),
});

const EMPTY_FORM: ProductFormValues = {
  categoryId: '',
  title: '',
  description: '',
  materials: '',
  tags: '',
  imageUrls: '',
  leadTimeDays: '',
  variants: [
    { title: '', priceRub: '', stockQty: '', unlimited: true, sku: '', axisValues: {}, imageMediaId: '' },
  ],
};

export function ProductForm() {
  const categories = useCategories();
  const taxonomy = useTaxonomy();
  const createProduct = useCreateProduct();
  const toast = useToast();
  const [error, setError] = useState<unknown>(null);
  const [images, setImages] = useState<UploadedImage[]>([]);
  // Значения по категориям: смена категории не тащит чужие коды, возврат — сохраняет набранное.
  const [attributeEdits, setAttributeEdits] = useState<
    Record<string, Record<string, AttributeDraftValue>>
  >({});
  const [availability, setAvailability] = useState<AvailabilityFormValues>(emptyAvailabilityForm);
  const [axes, setAxes] = useState<AxisDraftInput[]>([]);

  const { register, handleSubmit, control, reset, formState, getValues } = useForm<ProductFormValues>({
    defaultValues: EMPTY_FORM,
  });
  const variants = useFieldArray({ control, name: 'variants' });
  const categoryId = useWatch({ control, name: 'categoryId' }) ?? '';

  // Применимые определения и черновики значений: словарь живой, категория меняется на месте.
  const definitions = useMemo(
    () =>
      taxonomy.data && categoryId
        ? selectApplicableDefinitions(taxonomy.data.definitions, taxonomy.data.categories, categoryId)
        : [],
    [taxonomy.data, categoryId],
  );

  const attributeDrafts = useMemo(
    () => attributeEdits[categoryId] ?? toAttributeDrafts(definitions),
    [attributeEdits, categoryId, definitions],
  );
  const attributesPayload = toAttributesPayload(definitions, attributeDrafts);

  function generateMatrix() {
    setError(null);
    try {
      const combos = buildVariantCombos(toAxisDrafts(axes));
      variants.replace(
        mergeVariantRows(getValues('variants'), combos, (combo) => ({
          title: combo.title,
          priceRub: '',
          stockQty: '',
          unlimited: true,
          sku: '',
          axisValues: { ...combo.axisValues },
          imageMediaId: '',
        })),
      );
    } catch (matrixError) {
      setError(matrixError);
    }
  }

  const onSubmit = handleSubmit(async (values) => {
    setError(null);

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

    const draftsError = validateVariantDrafts(
      values.variants.map((variant) => ({
        title: variant.title.trim(),
        sku: variant.sku,
        axisValues: variant.axisValues ?? {},
      })),
    );
    if (draftsError) {
      setError(new Error(draftsError));
      return;
    }

    const leadTimeDays = parseLeadTime(values.leadTimeDays);
    if (leadTimeDays === INVALID_LEAD_TIME) {
      setError(new Error('Срок изготовления: целое число от 0 до 60'));
      return;
    }

    // Наличие и сроки (этап 2.1): проверка повторяет серверные инварианты.
    const availabilityResult = validateAvailabilityForm(availability);
    if (availabilityResult.error !== null || availabilityResult.payload === null) {
      setError(new Error(availabilityResult.error ?? 'Проверьте наличие и сроки'));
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
        axisValues: variant.axisValues ?? {},
        sku: variant.sku.trim().length > 0 ? variant.sku.trim() : null,
        imageMediaId:
          variant.imageMediaId !== '' &&
          images.some((image) => image.mediaId === variant.imageMediaId)
            ? variant.imageMediaId
            : null,
        isDefault: index === 0,
      }),
    );

    try {
      await createProduct.mutateAsync({
        categoryId: parsed.data.categoryId,
        title: parsed.data.title,
        description: parsed.data.description,
        materials,
        tags,
        imageUrls,
        imageMediaIds: images.map((image) => image.mediaId),
        leadTimeDays,
        ...availabilityResult.payload,
        ...(Object.keys(attributesPayload).length > 0 ? { attributes: attributesPayload } : {}),
        variants: payloadVariants,
      });
      reset(EMPTY_FORM);
      setImages([]);
      setAttributeEdits({});
      setAvailability(emptyAvailabilityForm());
      setAxes([]);
      toast.success('Товар создан черновиком — опубликуйте его в списке');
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
    <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-line bg-paper p-6">
      <h2 className="text-lg font-semibold">Новый товар</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          Категория
          <select
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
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

        <label className="block text-sm sm:col-span-2">
          Название
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="Плед крупной вязки"
            {...register('title')}
          />
          <span className="mt-1 block text-xs text-muted">
            Адрес в витрине соберётся из названия автоматически.
          </span>
        </label>

        <label className="block text-sm sm:col-span-2">
          Описание
          <textarea
            rows={4}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="Материал, размеры, особенности ухода"
            {...register('description')}
          />
        </label>

        <label className="block text-sm">
          Материалы (через запятую)
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="шерсть, хлопок"
            {...register('materials')}
          />
        </label>

        <label className="block text-sm">
          Теги (через запятую)
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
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
            className="mt-2 w-full rounded-card border border-line px-3 py-2"
            placeholder="https://example.com/photo.jpg — по одной в строке"
            {...register('imageUrls')}
          />
        </label>

        <label className="block text-sm">
          Срок изготовления, дней
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="пусто — сразу в наличии"
            inputMode="numeric"
            {...register('leadTimeDays')}
          />
        </label>
      </div>

      <ProductAvailabilityFields
        values={availability}
        disabled={createProduct.isPending}
        onChange={(patch) => setAvailability((current) => ({ ...current, ...patch }))}
      />

      {taxonomy.error ? <ErrorBox error={taxonomy.error} /> : null}
      {taxonomy.isPending && categoryId ? (
        <p className="text-xs text-muted">Загружаем словарь характеристик…</p>
      ) : null}
      {categoryId && !taxonomy.isPending && !taxonomy.error ? (
        <ProductAttributesFields
          definitions={definitions}
          drafts={attributeDrafts}
          missingNames={missingRequiredAttributeNames(definitions, attributesPayload)}
          disabled={createProduct.isPending}
          onChange={(code, value) =>
            setAttributeEdits((current) => ({
              ...current,
              [categoryId]: { ...(current[categoryId] ?? attributeDrafts), [code]: value },
            }))
          }
        />
      ) : null}

      <VariantAxesEditor
        axes={axes}
        disabled={createProduct.isPending}
        onChange={setAxes}
        onGenerate={generateMatrix}
      />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Варианты
          </h3>
          <button
            type="button"
            onClick={() =>
              variants.append({
                title: '',
                priceRub: '',
                stockQty: '',
                unlimited: true,
                sku: '',
                axisValues: {},
                imageMediaId: '',
              })
            }
            className="rounded-card border border-line px-3 py-1 text-sm hover:bg-line/30"
          >
            + Вариант
          </button>
        </div>

        {variants.fields.map((field, index) => (
          <div
            key={field.id}
            className="grid gap-3 rounded-card border border-line bg-paper p-3 sm:grid-cols-[1fr_140px_140px_auto]"
          >
            <label className="block text-sm">
              Название
              <input
                className="mt-1 w-full rounded-card border border-line px-2 py-1"
                placeholder={index === 0 ? 'Основной вариант' : 'Например: бежевый'}
                {...register(`variants.${index}.title`)}
              />
            </label>
            <label className="block text-sm">
              Цена, ₽
              <input
                className="mt-1 w-full rounded-card border border-line px-2 py-1"
                inputMode="decimal"
                {...register(`variants.${index}.priceRub`)}
              />
            </label>
            <label className="block text-sm">
              Остаток
              <input
                className="mt-1 w-full rounded-card border border-line px-2 py-1 disabled:opacity-40"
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
                  className="rounded-card border border-line px-2 py-1 text-xs hover:bg-line/30"
                >
                  удалить
                </button>
              ) : null}
            </div>
            <label className="block text-sm">
              SKU
              <input
                aria-label={`SKU варианта ${index + 1}`}
                className="mt-1 w-full rounded-card border border-line px-2 py-1"
                placeholder="необязательно"
                {...register(`variants.${index}.sku`)}
              />
            </label>
            <label className="block text-sm">
              Фото варианта
              <select
                aria-label={`Фото варианта ${index + 1}`}
                className="mt-1 w-full rounded-card border border-line px-2 py-1"
                {...register(`variants.${index}.imageMediaId`)}
              >
                <option value="">— без фото —</option>
                {images.map((image, imageIndex) => (
                  <option key={image.mediaId} value={image.mediaId}>
                    {`Фото ${imageIndex + 1}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ))}
      </section>

      {error ? <ErrorBox error={error} /> : null}

      <button
        type="submit"
        disabled={createProduct.isPending || formState.isSubmitting}
        className="rounded-card bg-ink px-4 py-2 font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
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
