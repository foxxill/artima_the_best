import { useForm } from 'react-hook-form';
import { useState } from 'react';
import { z } from 'zod';
import { parseRubles } from '../../lib/money';
import { ErrorBox } from '../../ui/PageState';
import { useCreateShop } from './queries';

const shopSchema = z.object({
  name: z.string().trim().min(2, 'Название от 2 символов').max(100),
  slug: z
    .string()
    .trim()
    .min(3, 'Адрес от 3 символов')
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Только латиница, цифры и дефис'),
  city: z.string().trim().max(100),
  contactPhone: z.string().trim().max(30),
  pickupAddress: z.string().trim().max(300),
  description: z.string().trim().max(2000),
  shippingRub: z.string().trim(),
  pickupAvailable: z.boolean(),
});

type ShopForm = z.infer<typeof shopSchema>;

export function ShopCreateForm() {
  const createShop = useCreateShop();
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, formState } = useForm<ShopForm>({
    defaultValues: {
      name: '',
      slug: '',
      city: '',
      contactPhone: '',
      pickupAddress: '',
      description: '',
      shippingRub: '',
      pickupAvailable: true,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    const parsed = shopSchema.safeParse(values);
    if (!parsed.success) {
      setError(new Error(parsed.error.issues[0]?.message ?? 'Проверьте поля'));
      return;
    }

    const shippingPriceMinor =
      parsed.data.shippingRub === '' ? 0 : parseRubles(parsed.data.shippingRub);
    if (shippingPriceMinor === null) {
      setError(new Error('Стоимость доставки: укажите сумму в рублях'));
      return;
    }

    try {
      await createShop.mutateAsync({
        name: parsed.data.name,
        slug: parsed.data.slug,
        city: parsed.data.city === '' ? null : parsed.data.city,
        contactPhone: parsed.data.contactPhone === '' ? null : parsed.data.contactPhone,
        pickupAddress: parsed.data.pickupAddress === '' ? null : parsed.data.pickupAddress,
        description: parsed.data.description === '' ? null : parsed.data.description,
        shippingPriceMinor,
        pickupAvailable: parsed.data.pickupAvailable,
      });
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Создайте мастерскую</h1>
        <p className="mt-1 text-sm text-stone-500">
          Одна мастерская на аккаунт. После создания появится роль SELLER и кабинет с товарами.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-stone-200 bg-white p-6">
        <label className="block text-sm">
          Название
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="Керамика у моря"
            {...register('name')}
          />
        </label>

        <label className="block text-sm">
          Адрес витрины
          <div className="mt-1 flex items-center gap-1 text-stone-500">
            <span className="text-xs">/api/shops/</span>
            <input
              className="w-full rounded-md border border-stone-300 px-3 py-2 text-stone-900"
              placeholder="keramika-u-morya"
              {...register('slug')}
            />
          </div>
        </label>

        <label className="block text-sm">
          Город
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="Санкт-Петербург"
            {...register('city')}
          />
        </label>

        <label className="block text-sm">
          Телефон для покупателей
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="+7 900 000-00-00"
            {...register('contactPhone')}
          />
        </label>

        <label className="block text-sm">
          Адрес самовывоза
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="Город, улица, дом"
            {...register('pickupAddress')}
          />
        </label>

        <label className="block text-sm">
          О мастерской
          <textarea
            rows={3}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="Что вы делаете и как"
            {...register('description')}
          />
        </label>

        <label className="block text-sm">
          Доставка, ₽
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="0 — бесплатно"
            inputMode="decimal"
            {...register('shippingRub')}
          />
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...register('pickupAvailable')} />
          Доступен самовывоз
        </label>

        {error ? <ErrorBox error={error} /> : null}

        <button
          type="submit"
          disabled={createShop.isPending || formState.isSubmitting}
          className="w-full rounded-md bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700 disabled:opacity-50"
        >
          {createShop.isPending ? 'Создаём…' : 'Создать мастерскую'}
        </button>
      </form>
    </div>
  );
}
