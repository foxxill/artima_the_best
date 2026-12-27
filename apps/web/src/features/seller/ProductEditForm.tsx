import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import { MAX_PRODUCT_IMAGES, deleteMedia, type UploadedImage } from '../../api/media';
import type { SellerProduct } from '../../api/types';
import { minorToRublesInput, parseRubles } from '../../lib/money';
import { Button } from '../../ui/Button';
import { ErrorBox } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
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
  toAxisDraftInputs,
  toAxisDrafts,
  validateVariantDrafts,
  type AxisDraftInput,
} from './variantAxes';
import {
  toAvailabilityForm,
  validateAvailabilityForm,
  type AvailabilityFormValues,
} from './availability';
import {
  useCancelProductSchedule,
  useScheduleProduct,
  useUpdateProduct,
} from './queries';

interface EditVariantValues {
  readonly id?: string;
  readonly title: string;
  readonly priceRub: string;
  readonly stockQty: string;
  readonly unlimited: boolean;
  readonly isDefault: boolean;
  readonly sku: string;
  readonly axisValues: Record<string, string>;
  readonly imageMediaId: string;
}

interface EditValues {
  readonly categoryId: string;
  readonly title: string;
  readonly description: string;
  readonly materials: string;
  readonly tags: string;
  readonly imageUrls: string;
  readonly leadTimeDays: string;
  readonly variants: EditVariantValues[];
}

function toDefaults(product: SellerProduct): EditValues {
  return {
    categoryId: product.categoryId,
    title: product.title,
    description: product.description,
    materials: product.materials.join(', '),
    tags: product.tags.join(', '),
    // Внешние ссылки идут в галерее после файлов `media`.
    imageUrls: product.imageUrls.slice(product.imageMediaIds.length).join('\n'),
    leadTimeDays: product.leadTimeDays === null ? '' : String(product.leadTimeDays),
    variants: product.variants
      .filter((variant) => variant.isActive)
      .map((variant) => ({
        id: variant.id,
        title: variant.title,
        priceRub: minorToRublesInput(variant.priceMinor),
        stockQty: variant.stockQty === null ? '' : String(variant.stockQty),
        unlimited: variant.stockQty === null,
        isDefault: variant.isDefault,
        sku: variant.sku ?? '',
        axisValues: { ...variant.axisValues },
        imageMediaId: variant.imageMediaId ?? '',
      })),
  };
}

/** Файлы `media` в порядке галереи: URL берётся из той же проекции `imageUrls`. */
function toInitialImages(product: SellerProduct): UploadedImage[] {
  return product.imageMediaIds.map((mediaId, index) => {
    const url = product.imageUrls[index] ?? '';
    return { mediaId, url, thumbUrl: url, width: 0, height: 0 };
  });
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

/** Полная замена активного набора вариантов: отсутствующие деактивируются сервером. */
export function ProductEditForm({
  product,
  onClose,
}: {
  readonly product: SellerProduct;
  readonly onClose: () => void;
}) {
  const update = useUpdateProduct();
  const toast = useToast();
  const categories = useCategories();
  const [images, setImages] = useState<UploadedImage[]>(() => toInitialImages(product));
  const [deferredDeleteIds, setDeferredDeleteIds] = useState<string[]>([]);
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, control, getValues } = useForm<EditValues>({
    defaultValues: toDefaults(product),
  });
  const variants = useFieldArray({ control, name: 'variants' });
  const categoriesOptions = flattenCategories(categories.data ?? []);

  const taxonomy = useTaxonomy();
  const categoryId = useWatch({ control, name: 'categoryId' }) ?? '';
  const definitions = useMemo(
    () =>
      taxonomy.data && categoryId
        ? selectApplicableDefinitions(taxonomy.data.definitions, taxonomy.data.categories, categoryId)
        : [],
    [taxonomy.data, categoryId],
  );
  // Значения по категориям: базовые берём из товара, смена категории не тащит чужие коды.
  const [attributeEdits, setAttributeEdits] = useState<
    Record<string, Record<string, AttributeDraftValue>>
  >({});
  const [availability, setAvailability] = useState<AvailabilityFormValues>(() =>
    toAvailabilityForm(product),
  );
  const [axes, setAxes] = useState<AxisDraftInput[]>(() =>
    toAxisDraftInputs(product.variants.filter((variant) => variant.isActive)),
  );
  const attributeDrafts = useMemo(
    () => attributeEdits[categoryId] ?? toAttributeDrafts(definitions, product.attributes),
    [attributeEdits, categoryId, definitions, product.attributes],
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
          isDefault: false,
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

    if (values.categoryId.trim().length === 0) {
      setError(new Error('Выберите категорию'));
      return;
    }
    if (values.title.trim().length < 3) {
      setError(new Error('Название от 3 символов'));
      return;
    }
    if (values.description.trim().length < 10) {
      setError(new Error('Описание от 10 символов'));
      return;
    }
    if (values.variants.length === 0) {
      setError(new Error('Нужен хотя бы один активный вариант'));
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

    // Наличие и сроки (этап 2.1): та же проверка, что на сервере.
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

    const variantsPayload: {
      id?: string;
      title: string;
      priceMinor: number;
      stockQty: number | null;
      attributes: Readonly<Record<string, string>>;
      axisValues: Readonly<Record<string, string>>;
      sku: string | null;
      imageMediaId: string | null;
      isDefault: boolean;
    }[] = [];

    for (const [index, variant] of values.variants.entries()) {
      const priceMinor = parseRubles(variant.priceRub);
      if (variant.title.trim().length === 0) {
        setError(new Error(`Вариант ${index + 1}: укажите название`));
        return;
      }
      if (priceMinor === null || priceMinor < 1) {
        setError(new Error(`Вариант ${index + 1}: цена должна быть больше нуля`));
        return;
      }
      if (!variant.unlimited) {
        const qty = Number.parseInt(variant.stockQty, 10);
        if (!Number.isInteger(qty) || qty < 0) {
          setError(new Error(`Вариант ${index + 1}: остаток — целое число ≥ 0 или «безлимит»`));
          return;
        }
      }

      const existing =
        variant.id === undefined
          ? undefined
          : product.variants.find((row) => row.id === variant.id);
      variantsPayload.push({
        ...(variant.id === undefined ? {} : { id: variant.id }),
        title: variant.title.trim(),
        priceMinor,
        stockQty: variant.unlimited ? null : Number.parseInt(variant.stockQty, 10),
        attributes: existing?.attributes ?? {},
        axisValues: variant.axisValues ?? {},
        sku: variant.sku.trim().length > 0 ? variant.sku.trim() : null,
        imageMediaId:
          variant.imageMediaId !== '' &&
          images.some((image) => image.mediaId === variant.imageMediaId)
            ? variant.imageMediaId
            : null,
        isDefault: variant.isDefault,
      });
    }

    try {
      await update.mutateAsync({
        productId: product.id,
        body: {
          categoryId: values.categoryId,
          title: values.title.trim(),
          description: values.description.trim(),
          materials: toCommaList(values.materials),
          tags: toCommaList(values.tags),
          // Оба массива вместе: сервер не потеряет привязки к `media`.
          imageUrls,
          imageMediaIds: images.map((image) => image.mediaId),
          leadTimeDays,
          ...availabilityResult.payload,
          attributes: attributesPayload,
          variants: variantsPayload,
        },
      });
      // Фото, снятые с сохранённой галереи, теперь свободны — удаляем файлы.
      // Ошибку не показываем: осиротевший файл добьёт фоновая очистка медиа.
      if (deferredDeleteIds.length > 0) {
        await Promise.all(
          deferredDeleteIds.map((mediaId) => deleteMedia(mediaId).catch(() => undefined)),
        );
        setDeferredDeleteIds([]);
      }
      toast.success('Изменения товара сохранены');
      onClose();
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <>
      <form
        onSubmit={onSubmit}
        className="mt-4 space-y-4 rounded-card border border-line bg-paper p-4"
      >
      <h4 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Редактирование
      </h4>

      <label className="block text-sm">
        Категория
        <select
          className="mt-1 w-full rounded-card border border-line px-3 py-2 disabled:opacity-50"
          disabled={categories.isPending}
          {...register('categoryId')}
        >
          <option value="">— выберите —</option>
          {categoriesOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {`${'— '.repeat(option.depth)}${option.name}`}
            </option>
          ))}
        </select>
      </label>
      {categories.error ? <ErrorBox error={categories.error} /> : null}

      <label className="block text-sm">
        Название
        <input
          className="mt-1 w-full rounded-card border border-line px-3 py-2"
          {...register('title')}
        />
      </label>

      <label className="block text-sm">
        Описание
        <textarea
          rows={4}
          className="mt-1 w-full rounded-card border border-line px-3 py-2"
          {...register('description')}
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Материалы (через запятую)
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('materials')}
          />
        </label>
        <label className="block text-sm">
          Теги (через запятую)
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('tags')}
          />
        </label>
        <label className="block text-sm">
          Срок изготовления, дней
          <input
            inputMode="numeric"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('leadTimeDays')}
          />
        </label>
      </div>

      <ProductAvailabilityFields
        values={availability}
        disabled={update.isPending}
        onChange={(patch) => setAvailability((current) => ({ ...current, ...patch }))}
      />

      {taxonomy.error ? <ErrorBox error={taxonomy.error} /> : null}
      {definitions.length > 0 ? (
        <ProductAttributesFields
          definitions={definitions}
          drafts={attributeDrafts}
          missingNames={missingRequiredAttributeNames(definitions, attributesPayload)}
          disabled={update.isPending}
          onChange={(code, value) =>
            setAttributeEdits((current) => ({
              ...current,
              [categoryId]: { ...(current[categoryId] ?? attributeDrafts), [code]: value },
            }))
          }
        />
      ) : null}

      <div className="space-y-2 text-sm">
        <span className="block">
          Фото — загрузите файлы (до {MAX_PRODUCT_IMAGES}) или вставьте ссылки
        </span>
        <ImageUploader
          images={images}
          disabled={update.isPending}
          onChange={setImages}
          onDeferredDelete={(image) =>
            setDeferredDeleteIds((ids) =>
              ids.includes(image.mediaId) ? ids : [...ids, image.mediaId],
            )
          }
        />
        <textarea
          rows={2}
          aria-label="Ссылки на фото"
          className="w-full rounded-card border border-line px-3 py-2"
          placeholder="https://example.com/photo.jpg — по одной в строке"
          {...register('imageUrls')}
        />
      </div>

      <VariantAxesEditor
        axes={axes}
        disabled={update.isPending}
        onChange={setAxes}
        onGenerate={generateMatrix}
      />

      <div className="space-y-2">
        {variants.fields.map((field, index) => (
          <div
            key={field.id}
            className="grid gap-3 rounded-card border border-line bg-paper p-3 sm:grid-cols-[1fr_130px_120px_auto]"
          >
            <input
              aria-label={`Название варианта ${index + 1}`}
              className="rounded-card border border-line px-2 py-1 text-sm"
              {...register(`variants.${index}.title`)}
            />
            <input
              aria-label={`Цена варианта ${index + 1}`}
              inputMode="decimal"
              className="rounded-card border border-line px-2 py-1 text-sm"
              {...register(`variants.${index}.priceRub`)}
            />
            <input
              aria-label={`Остаток варианта ${index + 1}`}
              inputMode="numeric"
              disabled={field.unlimited}
              className="rounded-card border border-line px-2 py-1 text-sm disabled:opacity-40"
              {...register(`variants.${index}.stockQty`)}
            />
            <div className="flex items-center gap-1 text-xs">
              <label className="flex items-center gap-1">
                <input type="checkbox" {...register(`variants.${index}.unlimited`)} />
                безлимит
              </label>
              {variants.fields.length > 1 ? (
                <button
                  type="button"
                  onClick={() => variants.remove(index)}
                  className="rounded border border-line px-1.5 py-1 hover:bg-line/30"
                >
                  удалить
                </button>
              ) : null}
            </div>
            <input
              aria-label={`SKU варианта ${index + 1}`}
              placeholder="SKU"
              className="rounded-card border border-line px-2 py-1 text-sm"
              {...register(`variants.${index}.sku`)}
            />
            <select
              aria-label={`Фото варианта ${index + 1}`}
              className="rounded-card border border-line px-2 py-1 text-sm"
              {...register(`variants.${index}.imageMediaId`)}
            >
              <option value="">— без фото —</option>
              {images.map((image, imageIndex) => (
                <option key={image.mediaId} value={image.mediaId}>
                  {`Фото ${imageIndex + 1}`}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {error ? <ErrorBox error={error} /> : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={update.isPending}
          className="rounded-card bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
        >
          {update.isPending ? 'Сохраняем…' : 'Сохранить'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-card border border-line px-4 py-2 text-sm hover:bg-line/30"
        >
          Отмена
        </button>
      </div>
      </form>

      {product.status === 'DRAFT' ? <ScheduleSection product={product} /> : null}
    </>
  );
}

/** Поле «Опубликовать в»: отдельное действие, не связанное с сохранением полей товара. */
function ScheduleSection({ product }: { readonly product: SellerProduct }) {
  const schedule = useScheduleProduct();
  const cancel = useCancelProductSchedule();
  const toast = useToast();
  const [value, setValue] = useState(() => toDateTimeLocal(product.scheduledPublishAt));
  const [error, setError] = useState<unknown>(null);
  const scheduled = product.scheduledPublishAt !== null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (value.trim().length === 0) {
      setError(new Error('Укажите дату и время публикации'));
      return;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      setError(new Error('Некорректная дата публикации'));
      return;
    }
    try {
      await schedule.mutateAsync({ productId: product.id, publishAt: date.toISOString() });
      toast.success('Публикация запланирована');
    } catch (submitError) {
      setError(submitError);
    }
  }

  async function cancelSchedule() {
    setError(null);
    try {
      await cancel.mutateAsync(product.id);
      toast.success('Расписание снято');
    } catch (cancelError) {
      setError(cancelError);
    }
  }

  return (
    <section className="mt-3 space-y-2 rounded-card border border-line bg-paper p-4">
      <h4 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Отложенная публикация
      </h4>
      <p className="text-xs text-muted">
        Черновик опубликуется автоматически: дата в будущем, не дальше 90 дней.
      </p>
      {scheduled ? (
        <p className="text-sm">
          Запланировано:{' '}
          {new Date(product.scheduledPublishAt ?? '').toLocaleString('ru-RU')}
        </p>
      ) : null}
      <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-2">
        <label className="block text-sm">
          Опубликовать в
          <input
            type="datetime-local"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-label="Дата публикации"
            className="mt-1 rounded-card border border-line px-3 py-2"
          />
        </label>
        <Button type="submit" size="sm" disabled={schedule.isPending}>
          {schedule.isPending ? 'Планируем…' : 'Запланировать'}
        </Button>
        {scheduled ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={cancel.isPending}
            onClick={() => void cancelSchedule()}
          >
            Снять расписание
          </Button>
        ) : null}
      </form>
      {error ? <ErrorBox error={error} /> : null}
    </section>
  );
}

/** `datetime-local` ждёт локальное время без зоны: переводим из ISO кабинета. */
function toDateTimeLocal(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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
