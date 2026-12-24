import { useForm } from 'react-hook-form';
import { useState } from 'react';
import type { Shop } from '../../api/types';
import { minorToRublesInput, parseRubles } from '../../lib/money';
import { ErrorBox } from '../../ui/PageState';
import { useUpdateMyShop } from './queries';

interface ShopValues {
  readonly name: string;
  readonly description: string;
  readonly city: string;
  readonly contactPhone: string;
  readonly pickupAddress: string;
  readonly returnPolicy: string;
  readonly shippingRub: string;
  readonly pickupAvailable: boolean;
}

function toDefaults(shop: Shop): ShopValues {
  return {
    name: shop.name,
    description: shop.description ?? '',
    city: shop.city ?? '',
    contactPhone: shop.contactPhone ?? '',
    pickupAddress: shop.pickupAddress ?? '',
    returnPolicy: shop.returnPolicy ?? '',
    shippingRub: minorToRublesInput(shop.shippingPriceMinor),
    pickupAvailable: shop.pickupAvailable,
  };
}

function optional(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function ShopSettingsForm({ shop, onClose }: { readonly shop: Shop; readonly onClose: () => void }) {
  const update = useUpdateMyShop();
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit } = useForm<ShopValues>({ defaultValues: toDefaults(shop) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    if (values.name.trim().length < 2) {
      setError(new Error('Название от 2 символов'));
      return;
    }
    if (values.name.trim().length > 100) {
      setError(new Error('Название не больше 100 символов'));
      return;
    }
    const returnPolicy = optional(values.returnPolicy);
    if (returnPolicy !== null && (returnPolicy.length < 20 || returnPolicy.length > 2000)) {
      setError(new Error('Условия возврата: от 20 до 2000 символов'));
      return;
    }

    const shippingPriceMinor = values.shippingRub.trim() === '' ? 0 : parseRubles(values.shippingRub);
    if (shippingPriceMinor === null) {
      setError(new Error('Стоимость доставки: укажите сумму в рублях'));
      return;
    }

    try {
      await update.mutateAsync({
        name: values.name.trim(),
        description: optional(values.description),
        city: optional(values.city),
        contactPhone: optional(values.contactPhone),
        pickupAddress: optional(values.pickupAddress),
        returnPolicy,
        shippingPriceMinor,
        pickupAvailable: values.pickupAvailable,
      });
      onClose();
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-line bg-paper p-5">
      <h2 className="text-lg font-semibold">Настройки мастерской</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          Название
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('name')}
          />
        </label>
        <label className="block text-sm">
          Город
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('city')}
          />
        </label>
        <label className="block text-sm">
          Телефон для покупателей
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('contactPhone')}
          />
        </label>
        <label className="block text-sm">
          Адрес самовывоза
          <input
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('pickupAddress')}
          />
        </label>
        <label className="block text-sm">
          Доставка, ₽
          <input
            inputMode="decimal"
            placeholder="0 — бесплатно"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('shippingRub')}
          />
        </label>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" {...register('pickupAvailable')} />
          Доступен самовывоз
        </label>
        <label className="block text-sm sm:col-span-2">
          О мастерской
          <textarea
            rows={3}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('description')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Условия возврата
          <textarea
            rows={3}
            placeholder="От 20 до 2000 символов; показываются на витрине бренда"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('returnPolicy')}
          />
        </label>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={update.isPending}
          className="rounded-card bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
        >
          {update.isPending ? 'Сохраняем…' : 'Сохранить настройки'}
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
  );
}