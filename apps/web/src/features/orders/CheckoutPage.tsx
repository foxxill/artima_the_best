import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { ApiError } from '../../api/client';
import { listAddresses } from '../../api/addresses';
import type { CheckoutGroup, CheckoutSession, CheckoutStep } from '../../api/checkout-types';
import { getProfile } from '../../api/profile';
import type { Address } from '../../api/types';
import { categoriesPath } from '../../app/paths';
import { useSession } from '../../app/session';
import { formatAddressLine } from '../../lib/address';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { GuestCheckout } from './GuestCheckout';
import {
  useCheckout,
  useCheckoutContact,
  useCheckoutPayment,
  useCheckoutSession,
  useCheckoutShipping,
} from './queries';

interface ContactValues {
  contactName: string;
  contactPhone: string;
  notes: string;
}

type ContactField = keyof ContactValues;

const contactSchema = z.object({
  contactName: z.string().trim().min(2, 'Укажите имя'),
  contactPhone: z.string().trim().min(5, 'Укажите телефон'),
  notes: z.string().trim().max(1000, 'Комментарий не длиннее 1000 символов'),
});

const CONTACT_IDS: Record<ContactField, string> = {
  contactName: 'checkout-name',
  contactPhone: 'checkout-phone',
  notes: 'checkout-notes',
};

const STEPS: readonly { readonly id: CheckoutStep; readonly label: string }[] = [
  { id: 'CONTACT', label: 'Контакт' },
  { id: 'SHIPPING', label: 'Доставка' },
  { id: 'PAYMENT', label: 'Оплата' },
  { id: 'REVIEW', label: 'Проверка' },
];

const addressInputId = (shopId: string): string => `checkout-address-${shopId}`;
const methodSelectId = (shopId: string): string => `checkout-method-${shopId}`;

interface DeliveryChoice {
  readonly methodId: string;
  readonly address: string;
}

/**
 * Оформление заказа: вошедшему — шаги `COM-02…COM-05` на checkout-сессии,
 * гостю — упрощённая форма без аккаунта (`CRT-06`, этап 6.5).
 */
export function CheckoutPage() {
  const session = useSession();
  if (session.isPending) {
    return <PageLoading />;
  }
  return session.data ? <SignedInCheckout /> : <GuestCheckout />;
}

function SignedInCheckout() {
  const session = useCheckoutSession();
  const contactMutation = useCheckoutContact();
  const shippingMutation = useCheckoutShipping();
  const paymentMutation = useCheckoutPayment();
  const checkout = useCheckout();
  const navigate = useNavigate();
  const profile = useQuery({ queryKey: ['profile'], queryFn: getProfile, retry: false });
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: listAddresses, retry: false });

  const [overrideStep, setOverrideStep] = useState<CheckoutStep | null>(null);
  const [delivery, setDelivery] = useState<Record<string, DeliveryChoice>>({});
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ContactField, string>>>({});
  const [deliveryErrors, setDeliveryErrors] = useState<Record<string, string>>({});
  const [consentsOverride, setConsentsOverride] = useState<{
    offer: boolean;
    privacy: boolean;
  } | null>(null);
  const [paymentOverride, setPaymentOverride] = useState<'fake' | 'sbp' | 'card' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const { register, handleSubmit, getValues, reset, setFocus } = useForm<ContactValues>({
    defaultValues: { contactName: '', contactPhone: '', notes: '' },
  });
  const defaultsApplied = useRef(false);

  // Контакты из профиля подставляются один раз и не затирают уже введённое пользователем.
  useEffect(() => {
    if (!profile.data || defaultsApplied.current) {
      return;
    }
    defaultsApplied.current = true;
    const current = getValues();
    reset({
      contactName: current.contactName || profile.data.displayName || '',
      contactPhone: current.contactPhone || profile.data.phone || '',
      notes: current.notes,
    });
  }, [profile.data, getValues, reset]);

  const data = session.data;
  const groups = useMemo(() => data?.groups ?? [], [data]);

  // Шаг сессии — источник истины; локальный шаг позволяет вернуться назад.
  const step: CheckoutStep = overrideStep ?? data?.step ?? 'CONTACT';
  const consents = consentsOverride ?? data?.consents ?? { offer: false, privacy: false };
  const paymentMethod: 'fake' | 'sbp' | 'card' =
    paymentOverride ??
    (data?.paymentMethod === 'sbp' || data?.paymentMethod === 'card' ? data.paymentMethod : 'fake');

  const defaultAddressText = useMemo(() => {
    const list = addresses.data ?? [];
    const primary = list.find((item) => item.isDefault) ?? list[0];
    return primary ? formatAddressLine(primary) : '';
  }, [addresses.data]);

  // Методы по умолчанию и основной адрес подставляются один раз.
  const deliveryDefaultsApplied = useRef(false);
  useEffect(() => {
    if (!data || deliveryDefaultsApplied.current) {
      return;
    }
    deliveryDefaultsApplied.current = true;
    setDelivery((current) => {
      const next: Record<string, DeliveryChoice> = { ...current };
      for (const group of data.groups) {
        if (next[group.shopId]) {
          continue;
        }
        const selected =
          group.deliveryOptions.find((option) => option.methodId === group.selectedMethodId) ??
          group.deliveryOptions.find((option) => option.available);
        if (!selected) {
          continue;
        }
        next[group.shopId] = {
          methodId: selected.methodId,
          address: selected.isPickup ? '' : defaultAddressText,
        };
      }
      return next;
    });
  }, [data, defaultAddressText]);

  // Основной адрес адресной книги подставляется один раз, когда он загрузился.
  const addressDefaultsApplied = useRef(false);
  useEffect(() => {
    if (!defaultAddressText || addressDefaultsApplied.current) {
      return;
    }
    addressDefaultsApplied.current = true;
    setDelivery((current) => {
      const next: Record<string, DeliveryChoice> = { ...current };
      for (const group of groups) {
        const choice = next[group.shopId];
        if (!choice) {
          continue;
        }
        const option = group.deliveryOptions.find((item) => item.methodId === choice.methodId);
        if (option && !option.isPickup && choice.address.trim() === '') {
          next[group.shopId] = { ...choice, address: defaultAddressText };
        }
      }
      return next;
    });
  }, [defaultAddressText, groups]);

  if (session.isPending) {
    return <PageLoading />;
  }
  if (session.error) {
    return <ErrorBox error={session.error} />;
  }
  if (!data || data.groups.length === 0) {
    return (
      <EmptyState>
        Корзина пуста. <Link to={categoriesPath()}>Перейти в каталог →</Link>
      </EmptyState>
    );
  }

  const pending =
    contactMutation.isPending ||
    shippingMutation.isPending ||
    paymentMutation.isPending ||
    checkout.isPending;
  const unpaidOrderId = unpaidOrderIdFrom(error);

  function updateDelivery(shopId: string, next: DeliveryChoice) {
    // Переключение на доставку подставляет основной адрес, если поле ещё пустое.
    const group = groups.find((item) => item.shopId === shopId);
    const option = group?.deliveryOptions.find((item) => item.methodId === next.methodId);
    const normalized =
      option && !option.isPickup && next.address.trim() === '' && defaultAddressText.length > 0
        ? { ...next, address: defaultAddressText }
        : next;
    setDelivery((current) => ({ ...current, [shopId]: normalized }));
    setDeliveryErrors((current) => {
      if (!(shopId in current)) {
        return current;
      }
      const cleared = { ...current };
      delete cleared[shopId];
      return cleared;
    });
  }

  const submitContact = handleSubmit(async (values) => {
    setError(null);
    const parsed = contactSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<ContactField, string>> = {};
      const order: readonly ContactField[] = ['contactName', 'contactPhone', 'notes'];
      for (const field of order) {
        const issue = parsed.error.issues.find((item) => item.path[0] === field);
        if (issue) {
          nextErrors[field] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      const first = order.find((field) => nextErrors[field] !== undefined);
      if (first) {
        setFocus(first);
      }
      return;
    }
    setFieldErrors({});
    try {
      await contactMutation.mutateAsync({
        contactName: parsed.data.contactName,
        contactPhone: parsed.data.contactPhone,
        ...(parsed.data.notes.length > 0 ? { notes: parsed.data.notes } : {}),
      });
      setOverrideStep(null);
    } catch (submitError) {
      setError(submitError);
    }
  });

  async function submitShipping() {
    setError(null);
    setDeliveryErrors({});
    const choices: { shopId: string; methodId: string; address?: string }[] = [];
    const errors: Record<string, string> = {};
    for (const group of groups) {
      const choice = delivery[group.shopId] ?? defaultChoice(group);
      if (!choice) {
        errors[group.shopId] = `Выберите способ получения для «${group.shopName}»`;
        continue;
      }
      const option = group.deliveryOptions.find((item) => item.methodId === choice.methodId);
      if (!option || !option.available) {
        errors[group.shopId] = `Доставка для «${group.shopName}» недоступна по этому адресу`;
        continue;
      }
      if (!option.isPickup && choice.address.trim().length === 0) {
        errors[group.shopId] = `Укажите адрес доставки для «${group.shopName}»`;
        continue;
      }
      choices.push({
        shopId: group.shopId,
        methodId: choice.methodId,
        ...(option.isPickup ? {} : { address: choice.address.trim() }),
      });
    }
    if (Object.keys(errors).length > 0) {
      setDeliveryErrors(errors);
      const firstShopId = groups.find((group) => errors[group.shopId] !== undefined)?.shopId;
      if (firstShopId) {
        document.getElementById(addressInputId(firstShopId))?.focus();
      }
      return;
    }
    const firstAddress = choices.find((choice) => choice.address)?.address;
    try {
      await shippingMutation.mutateAsync({
        ...(firstAddress
          ? { address: { line: firstAddress, city: data?.address?.city ?? undefined } }
          : {}),
        delivery: choices,
      });
      setOverrideStep(null);
    } catch (submitError) {
      setError(submitError);
    }
  }

  async function submitPayment() {
    setError(null);
    try {
      await paymentMutation.mutateAsync({ paymentMethod, consents });
      setOverrideStep(null);
      setConsentsOverride(null);
      setPaymentOverride(null);
    } catch (submitError) {
      setError(submitError);
    }
  }

  async function submitOrder() {
    setError(null);
    try {
      const response = await checkout.mutateAsync({
        key: idempotencyKey,
        body: { sessionId: data?.id ?? '' },
      });
      const first = response.orders[0];
      const confirmation = first?.confirmationUrl;
      if (confirmation) {
        // confirmationUrl задаёт fake-провайдер: `/pay/sbp/...` или `/dev/pay/...`.
        const target = new URL(confirmation, window.location.origin);
        void navigate(`${target.pathname}${target.search}`);
        return;
      }
      // Подтверждение заказа (`COM-06`, этап 6.5): номера заказов и следующие шаги.
      void navigate(`/checkout/success/${response.checkoutId}`, { state: { response } });
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="label-micro">Заказ</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Оформление заказа
        </h1>
        <p className="mt-1 text-sm text-muted">
          Один заказ на бренд. Доставка и самовывоз выбираются отдельно для каждого.
        </p>
      </div>

      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Шаги оформления">
        {STEPS.map((item, index) => (
          <li
            key={item.id}
            aria-current={item.id === step ? 'step' : undefined}
            className={
              item.id === step
                ? 'rounded-card border border-ink px-3 py-1 font-semibold text-ink'
                : 'rounded-card border border-line px-3 py-1 text-muted'
            }
          >
            {index + 1}. {item.label}
          </li>
        ))}
      </ol>

      {groups.length > 1 ? (
        <div
          role="status"
          className="rounded-card border border-line bg-card px-4 py-3 text-sm text-ink"
        >
          Будет создано {groups.length} {ordersWord(groups.length)}, по одному на бренд. Они
          отправляются отдельно, сроки и стоимость доставки различаются.
        </div>
      ) : null}
      {error ? <ErrorBox error={error} /> : null}
      {unpaidOrderId ? (
        <p className="text-sm">
          <Link to={`/orders/${unpaidOrderId}`}>Открыть неоплаченный заказ →</Link>
        </p>
      ) : null}
      {data.blockers.includes('DELIVERY_NOT_AVAILABLE') ? (
        <div
          role="status"
          className="rounded-card border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
        >
          Для одного из брендов доставка по этому адресу недоступна.{' '}
          <Link to="/cart">Вернуться в корзину</Link>.
        </div>
      ) : null}

      {step === 'CONTACT' ? (
        <form onSubmit={submitContact} className="space-y-4" noValidate>
          <section className="grid gap-4 rounded-card border border-line bg-paper p-5 sm:grid-cols-2">
            <label className="block text-sm" htmlFor={CONTACT_IDS.contactName}>
              Имя и фамилия
              <input
                id={CONTACT_IDS.contactName}
                autoComplete="name"
                aria-invalid={fieldErrors.contactName ? true : undefined}
                aria-describedby={
                  fieldErrors.contactName ? `${CONTACT_IDS.contactName}-error` : undefined
                }
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="Иван Петров"
                {...register('contactName')}
              />
              {fieldErrors.contactName ? (
                <span
                  id={`${CONTACT_IDS.contactName}-error`}
                  className="mt-1 block text-xs font-medium text-signal-strong"
                >
                  {fieldErrors.contactName}
                </span>
              ) : null}
            </label>
            <label className="block text-sm" htmlFor={CONTACT_IDS.contactPhone}>
              Телефон
              <input
                id={CONTACT_IDS.contactPhone}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                aria-invalid={fieldErrors.contactPhone ? true : undefined}
                aria-describedby={
                  fieldErrors.contactPhone ? `${CONTACT_IDS.contactPhone}-error` : undefined
                }
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="+7 900 000-00-00"
                {...register('contactPhone')}
              />
              {fieldErrors.contactPhone ? (
                <span
                  id={`${CONTACT_IDS.contactPhone}-error`}
                  className="mt-1 block text-xs font-medium text-signal-strong"
                >
                  {fieldErrors.contactPhone}
                </span>
              ) : null}
            </label>
            <label className="block text-sm sm:col-span-2" htmlFor={CONTACT_IDS.notes}>
              Комментарий (необязательно)
              <textarea
                id={CONTACT_IDS.notes}
                autoComplete="off"
                aria-invalid={fieldErrors.notes ? true : undefined}
                aria-describedby={fieldErrors.notes ? `${CONTACT_IDS.notes}-error` : undefined}
                rows={2}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="Пожелания к заказу"
                {...register('notes')}
              />
              {fieldErrors.notes ? (
                <span
                  id={`${CONTACT_IDS.notes}-error`}
                  className="mt-1 block text-xs font-medium text-signal-strong"
                >
                  {fieldErrors.notes}
                </span>
              ) : null}
            </label>
          </section>
          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              {contactMutation.isPending ? 'Сохраняем…' : 'Далее: доставка'}
            </Button>
          </div>
        </form>
      ) : null}

      {step === 'SHIPPING' ? (
        <div className="space-y-4">
          {groups.map((group) => (
            <DeliverySection
              key={group.shopId}
              group={group}
              choice={delivery[group.shopId] ?? defaultChoice(group)}
              error={deliveryErrors[group.shopId]}
              addresses={addresses.data ?? []}
              onChange={(next) => updateDelivery(group.shopId, next)}
            />
          ))}
          <div className="flex flex-wrap justify-between gap-3">
            <Button type="button" variant="outline" onClick={() => setOverrideStep('CONTACT')}>
              Назад
            </Button>
            <Button type="button" onClick={() => void submitShipping()} disabled={pending}>
              {shippingMutation.isPending ? 'Сохраняем…' : 'Далее: оплата'}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 'PAYMENT' ? (
        <div className="space-y-4">
          <section className="space-y-3 rounded-card border border-line bg-paper p-5">
            <label className="block text-sm" htmlFor="checkout-payment-method">
              Способ оплаты
              <select
                id="checkout-payment-method"
                value={paymentMethod}
                onChange={(event) =>
                  setPaymentOverride(
                    event.target.value === 'sbp'
                      ? 'sbp'
                      : event.target.value === 'card'
                        ? 'card'
                        : 'fake',
                  )
                }
                className="mt-1 w-full rounded-card border border-line bg-white px-3 py-2 text-ink"
              >
                <option value="fake">Демо-оплата</option>
                <option value="sbp">СБП (демо)</option>
                <option value="card">Карта (демо)</option>
              </select>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={consents.offer}
                onChange={(event) =>
                  setConsentsOverride({ ...consents, offer: event.target.checked })
                }
                className="mt-1"
              />
              <span>Принимаю условия оферты и правила площадки</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={consents.privacy}
                onChange={(event) =>
                  setConsentsOverride({ ...consents, privacy: event.target.checked })
                }
                className="mt-1"
              />
              <span>Согласен на обработку персональных данных</span>
            </label>
          </section>
          <div className="flex flex-wrap justify-between gap-3">
            <Button type="button" variant="outline" onClick={() => setOverrideStep('SHIPPING')}>
              Назад
            </Button>
            <Button
              type="button"
              onClick={() => void submitPayment()}
              disabled={pending || !consents.offer || !consents.privacy}
            >
              {paymentMutation.isPending ? 'Сохраняем…' : 'Далее: проверка'}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 'REVIEW' ? (
        <div className="space-y-4">
          <ReviewSummary session={data} />
          <div className="flex flex-wrap justify-between gap-3">
            <Button type="button" variant="outline" onClick={() => setOverrideStep('PAYMENT')}>
              Назад
            </Button>
            <Button
              type="button"
              onClick={() => void submitOrder()}
              disabled={pending || !data.canSubmit}
            >
              {checkout.isPending ? 'Создаём заказы…' : 'Подтвердить и оплатить'}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Метод по умолчанию: выбранный в сессии или первый доступный. */
function defaultChoice(group: CheckoutGroup): DeliveryChoice | null {
  const selected =
    group.deliveryOptions.find((option) => option.methodId === group.selectedMethodId) ??
    group.deliveryOptions.find((option) => option.available);
  if (!selected) {
    return null;
  }
  return { methodId: selected.methodId, address: '' };
}

interface DeliverySectionProps {
  readonly group: CheckoutGroup;
  readonly choice: DeliveryChoice | null;
  readonly error: string | undefined;
  readonly addresses: readonly Address[];
  readonly onChange: (next: DeliveryChoice) => void;
}

function DeliverySection({ group, choice, error, addresses, onChange }: DeliverySectionProps) {
  const selected = group.deliveryOptions.find((option) => option.methodId === choice?.methodId);
  const isPickup = selected?.isPickup ?? false;
  return (
    <section className="space-y-4 rounded-card border border-line bg-paper p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{group.shopName}</h2>
        <span className="text-sm text-muted">{formatMinor(group.itemsTotalMinor)}</span>
      </header>

      <ul className="space-y-2 text-sm">
        {group.items.map((item) => (
          <li key={item.itemId} className="flex justify-between gap-4">
            <span>
              {item.title} · {item.variantTitle} × {item.qty}
            </span>
            <span>{formatMinor(item.lineTotalMinor)}</span>
          </li>
        ))}
      </ul>

      <div className="space-y-1 text-sm">
        {group.leadTimeDays !== null ? (
          <p className="text-muted">Срок изготовления: до {group.leadTimeDays} дн.</p>
        ) : null}
        <p className="text-muted">
          Продавец: {group.seller.name}
          {group.seller.city ? `, ${group.seller.city}` : ''}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm" htmlFor={methodSelectId(group.shopId)}>
          Получение
          <select
            id={methodSelectId(group.shopId)}
            name={`method-${group.shopId}`}
            value={choice?.methodId ?? ''}
            onChange={(event) =>
              onChange({ methodId: event.target.value, address: choice?.address ?? '' })
            }
            className="mt-1 w-full rounded-card border border-line bg-white px-3 py-2 text-ink"
          >
            {group.deliveryOptions.map((option) => (
              <option key={option.methodId} value={option.methodId} disabled={!option.available}>
                {option.name}
                {option.priceMinor === 0 ? ' — бесплатно' : ` — ${formatMinor(option.priceMinor)}`}
                {option.available ? '' : ' (недоступно)'}
              </option>
            ))}
          </select>
        </label>

        {isPickup ? (
          <div className="self-end text-sm text-muted">
            Адрес бренда придёт в заказе после оплаты.
          </div>
        ) : (
          <div className="space-y-2">
            {addresses.length > 0 ? (
              <label className="block text-sm" htmlFor={`checkout-address-pick-${group.shopId}`}>
                Сохранённый адрес
                <select
                  id={`checkout-address-pick-${group.shopId}`}
                  value=""
                  onChange={(event) => {
                    const picked = addresses.find((item) => item.id === event.target.value);
                    if (picked) {
                      onChange({
                        methodId: choice?.methodId ?? '',
                        address: formatAddressLine(picked),
                      });
                    }
                  }}
                  className="mt-1 w-full rounded-card border border-line bg-white px-3 py-2 text-ink"
                >
                  <option value="">Выбрать из адресной книги</option>
                  {addresses.map((item) => (
                    <option key={item.id} value={item.id}>
                      {addressOptionLabel(item)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block text-sm" htmlFor={addressInputId(group.shopId)}>
              Адрес
              <input
                id={addressInputId(group.shopId)}
                name={`address-${group.shopId}`}
                autoComplete="street-address"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${addressInputId(group.shopId)}-error` : undefined}
                value={choice?.address ?? ''}
                onChange={(event) =>
                  onChange({ methodId: choice?.methodId ?? '', address: event.target.value })
                }
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="Город, улица, дом, квартира"
              />
              {error ? (
                <span
                  id={`${addressInputId(group.shopId)}-error`}
                  className="mt-1 block text-xs font-medium text-signal-strong"
                >
                  {error}
                </span>
              ) : null}
            </label>
          </div>
        )}
      </div>
    </section>
  );
}

function ReviewSummary({ session }: { readonly session: CheckoutSession }) {
  return (
    <section className="space-y-4 rounded-card border border-line bg-paper p-5">
      <h2 className="font-semibold">Проверьте заказ</h2>
      <p className="text-sm text-muted">
        {session.contact.name} · {session.contact.phone}
      </p>
      {session.groups.map((group) => (
        <div key={group.shopId} className="space-y-1 border-t border-line pt-3 text-sm">
          <div className="flex justify-between gap-4">
            <span className="font-semibold">{group.shopName}</span>
            <span>{formatMinor(group.totalMinor)}</span>
          </div>
          <p className="text-muted">
            Продавец: {group.seller.name}
            {group.seller.city ? `, ${group.seller.city}` : ''}
          </p>
          <p className="text-muted">
            Доставка: {formatMinor(group.shippingCostMinor)}
            {group.leadTimeDays !== null ? ` · срок до ${group.leadTimeDays} дн.` : ''}
          </p>
          {group.deliveryError ? (
            <p className="text-signal-strong">Доставка по этому адресу недоступна</p>
          ) : null}
          {group.minOrderShortfallMinor > 0 ? (
            <p className="text-signal-strong">
              До минимальной суммы заказа не хватает {formatMinor(group.minOrderShortfallMinor)}
            </p>
          ) : null}
        </div>
      ))}
      <div className="space-y-1 border-t border-line pt-3 text-sm text-muted">
        <div>Товары: {formatMinor(session.totals.itemsMinor)}</div>
        <div>Доставка: {formatMinor(session.totals.shippingMinor)}</div>
        <div>
          {session.tax.note}: {formatMinor(session.totals.taxMinor)}
        </div>
        <div className="text-2xl font-semibold text-ink">
          {formatMinor(session.totals.totalMinor)}
        </div>
      </div>
    </section>
  );
}

/** `409 UNPAID_ORDER_EXISTS` несёт `details.orderId` — даём ссылку на неоплаченный заказ. */
function unpaidOrderIdFrom(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== 'UNPAID_ORDER_EXISTS') {
    return null;
  }
  const details = error.details;
  if (typeof details !== 'object' || details === null || !('orderId' in details)) {
    return null;
  }
  return typeof details.orderId === 'string' ? details.orderId : null;
}

/** «2 заказа», «5 заказов» — для уведомления о нескольких брендах в корзине. */
function ordersWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return 'заказ';
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'заказа';
  }
  return 'заказов';
}

/** Подпись адреса в селекте адресной книги: основной помечен явно. */
function addressOptionLabel(address: Address): string {
  const line = formatAddressLine(address);
  return address.isDefault ? `Основной · ${line}` : line;
}






