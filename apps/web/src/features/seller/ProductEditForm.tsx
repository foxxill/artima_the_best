import { useFieldArray, useForm } from 'react-hook-form';
import { useState } from 'react';
import type { SellerProduct } from '../../api/types';
import { minorToRublesInput, parseRubles } from '../../lib/money';
import { ErrorBox } from '../../ui/PageState';
import { useUpdateProduct } from './queries';

interface EditVariantValues {
  readonly id: string;
  readonly title: string;
  readonly priceRub: string;
  readonly stockQty: string;
  readonly unlimited: boolean;
  readonly isDefault: boolean;
}

interface EditValues {
  readonly title: string;
  readonly description: string;
  readonly materials: string;
  readonly tags: string;
  readonly leadTimeDays: string;
  readonly variants: EditVariantValues[];
}

function toDefaults(product: SellerProduct): EditValues {
  return {
    title: product.title,
    description: product.description,
    materials: product.materials.join(', '),
    tags: product.tags.join(', '),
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
      })),
  };
}

function toCommaList(value: string): string[] {
  return value
    .split(',')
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
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, control } = useForm<EditValues>({
    defaultValues: toDefaults(product),
  });
  const variants = useFieldArray({ control, name: 'variants' });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);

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

    const leadTimeDays = parseLeadTime(values.leadTimeDays);
    if (leadTimeDays === INVALID_LEAD_TIME) {
      setError(new Error('Срок изготовления: целое число от 0 до 60'));
      return;
    }

    const variantsPayload: {
      id: string;
      title: string;
      priceMinor: number;
      stockQty: number | null;
      attributes: Readonly<Record<string, string>>;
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

      const existing = product.variants.find((row) => row.id === variant.id);
      variantsPayload.push({
        id: variant.id,
        title: variant.title.trim(),
        priceMinor,
        stockQty: variant.unlimited ? null : Number.parseInt(variant.stockQty, 10),
        attributes: existing?.attributes ?? {},
        isDefault: variant.isDefault,
      });
    }

    try {
      await update.mutateAsync({
        productId: product.id,
        body: {
          title: values.title.trim(),
          description: values.description.trim(),
          materials: toCommaList(values.materials),
          tags: toCommaList(values.tags),
          leadTimeDays,
          variants: variantsPayload,
        },
      });
      onClose();
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <form
      onSubmit={onSubmit}
      className="mt-4 space-y-4 rounded-lg border border-stone-300 bg-stone-50 p-4"
    >
      <h4 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
        Редактирование
      </h4>

      <label className="block text-sm">
        Название
        <input
          className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
          {...register('title')}
        />
      </label>

      <label className="block text-sm">
        Описание
        <textarea
          rows={4}
          className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
          {...register('description')}
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Материалы (через запятую)
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            {...register('materials')}
          />
        </label>
        <label className="block text-sm">
          Теги (через запятую)
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            {...register('tags')}
          />
        </label>
        <label className="block text-sm">
          Срок изготовления, дней
          <input
            inputMode="numeric"
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            {...register('leadTimeDays')}
          />
        </label>
      </div>

      <div className="space-y-2">
        {variants.fields.map((field, index) => (
          <div
            key={field.id}
            className="grid gap-3 rounded-lg border border-stone-200 bg-white p-3 sm:grid-cols-[1fr_130px_120px_auto]"
          >
            <input
              aria-label={`Название варианта ${index + 1}`}
              className="rounded-md border border-stone-300 px-2 py-1 text-sm"
              {...register(`variants.${index}.title`)}
            />
            <input
              aria-label={`Цена варианта ${index + 1}`}
              inputMode="decimal"
              className="rounded-md border border-stone-300 px-2 py-1 text-sm"
              {...register(`variants.${index}.priceRub`)}
            />
            <input
              aria-label={`Остаток варианта ${index + 1}`}
              inputMode="numeric"
              disabled={field.unlimited}
              className="rounded-md border border-stone-300 px-2 py-1 text-sm disabled:opacity-40"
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
                  className="rounded border border-stone-300 px-1.5 py-1 hover:bg-stone-100"
                >
                  удалить
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {error ? <ErrorBox error={error} /> : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={update.isPending}
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
        >
          {update.isPending ? 'Сохраняем…' : 'Сохранить'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-stone-300 px-4 py-2 text-sm hover:bg-stone-100"
        >
          Отмена
        </button>
      </div>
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
