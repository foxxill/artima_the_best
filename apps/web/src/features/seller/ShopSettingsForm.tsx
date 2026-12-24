import { useForm } from 'react-hook-form';
import { useState } from 'react';
import type { UploadedImage } from '../../api/media';
import type { Shop } from '../../api/types';
import { minorToRublesInput, parseRubles } from '../../lib/money';
import { ErrorBox } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { ImageField } from './ImageField';
import { useUpdateMyShop } from './queries';

interface ShopValues {
  readonly name: string;
  readonly description: string;
  readonly specialization: string;
  readonly story: string;
  readonly productionInfo: string;
  readonly productionTerms: string;
  readonly websiteUrl: string;
  readonly socialLinks: string;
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
    specialization: shop.specialization ?? '',
    story: shop.story ?? '',
    productionInfo: shop.productionInfo ?? '',
    productionTerms: shop.productionTerms ?? '',
    websiteUrl: shop.websiteUrl ?? '',
    socialLinks: shop.socialLinks.join('\n'),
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

function isHttpLink(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function ShopSettingsForm({ shop, onClose }: { readonly shop: Shop; readonly onClose: () => void }) {
  const update = useUpdateMyShop();
  const toast = useToast();
  const [error, setError] = useState<unknown>(null);
  const [logo, setLogo] = useState<UploadedImage | null>(null);
  const [cover, setCover] = useState<UploadedImage | null>(null);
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

    const websiteUrl = optional(values.websiteUrl);
    if (websiteUrl !== null && !isHttpLink(websiteUrl)) {
      setError(new Error('Сайт бренда: ссылка должна начинаться с http:// или https://'));
      return;
    }
    const socialLinks = values.socialLinks
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (socialLinks.length > 10) {
      setError(new Error('Соцсети: не больше 10 ссылок'));
      return;
    }
    const badLink = socialLinks.find((link) => !isHttpLink(link));
    if (badLink !== undefined) {
      setError(new Error(`Ссылка должна начинаться с http:// или https://: ${badLink}`));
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
        specialization: optional(values.specialization),
        story: optional(values.story),
        productionInfo: optional(values.productionInfo),
        productionTerms: optional(values.productionTerms),
        websiteUrl,
        socialLinks,
        city: optional(values.city),
        contactPhone: optional(values.contactPhone),
        pickupAddress: optional(values.pickupAddress),
        returnPolicy,
        shippingPriceMinor,
        pickupAvailable: values.pickupAvailable,
        ...(logo ? { logoMediaId: logo.mediaId } : {}),
        ...(cover ? { coverMediaId: cover.mediaId } : {}),
      });
      toast.success('Настройки бренда сохранены');
      onClose();
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-card border border-line bg-paper p-5">
      <h2 className="text-lg font-semibold">Настройки бренда</h2>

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
            autoComplete="address-level2"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('city')}
          />
        </label>
        <label className="block text-sm">
          Телефон для покупателей
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('contactPhone')}
          />
        </label>
        <label className="block text-sm">
          Адрес самовывоза
          <input
            autoComplete="street-address"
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
          О бренде
          <textarea
            rows={3}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('description')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Специализация
          <input
            maxLength={200}
            placeholder="Например, керамика ручной работы"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('specialization')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          История бренда
          <textarea
            rows={4}
            placeholder="Как всё началось и что для вас важно в работе"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('story')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Производство
          <textarea
            rows={3}
            placeholder="Материалы, техника, процесс и люди"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('productionInfo')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Условия производства
          <textarea
            rows={3}
            placeholder="Сроки изготовления под заказ, предзаказ, индивидуальные размеры"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('productionTerms')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Условия возврата
          <textarea
            rows={3}
            placeholder="От 20 до 2000 символов; показываются на витрине бренда и до оплаты"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('returnPolicy')}
          />
        </label>
        <label className="block text-sm">
          Сайт бренда
          <input
            type="url"
            inputMode="url"
            autoComplete="url"
            placeholder="https://example.com"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('websiteUrl')}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Соцсети
          <textarea
            rows={3}
            autoComplete="off"
            placeholder={'Одна ссылка на строку, например https://t.me/brand'}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('socialLinks')}
          />
        </label>
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        <ImageField
          id="shop-logo"
          label="Логотип"
          currentUrl={shop.logoUrl}
          value={logo}
          disabled={update.isPending}
          onChange={setLogo}
        />
        <ImageField
          id="shop-cover"
          label="Обложка витрины"
          currentUrl={shop.coverUrl}
          value={cover}
          disabled={update.isPending}
          onChange={setCover}
        />
      </section>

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