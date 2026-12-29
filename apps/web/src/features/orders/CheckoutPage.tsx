import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { ApiError } from '../../api/client';
import { getProfile } from '../../api/profile';
import { listAddresses } from '../../api/addresses';
import type { Address } from '../../api/types';
import type { CartItemView } from '../../api/cart-types';
import type { CheckoutDelivery } from '../../api/orders-types';
import { categoriesPath } from '../../app/paths';
import { formatAddressLine } from '../../lib/address';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useCart } from '../cart/queries';
import { useCheckout } from './queries';

interface ShopGroup {
  readonly shopId: string;
  readonly shopName: string;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
  /** Условия возврата и срок изготовления: показываются до оплаты (этап 5). */
  readonly returnPolicy: string | null;
  readonly leadTimeDays: number | null;
  readonly items: readonly CartItemView[];
  readonly itemsTotalMinor: number;
}

interface DeliveryChoice {
  readonly method: 'pickup' | 'shipping';
  readonly address: string;
}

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

const addressInputId = (shopId: string): string => `checkout-address-${shopId}`;

export function CheckoutPage() {
  const cart = useCart(true);
  const profile = useQuery({ queryKey: ['profile'], queryFn: getProfile, retry: false });
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: listAddresses, retry: false });
  const checkout = useCheckout();
  const navigate = useNavigate();
  const [delivery, setDelivery] = useState<Record<string, DeliveryChoice>>({});
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ContactField, string>>>({});
  const [deliveryErrors, setDeliveryErrors] = useState<Record<string, string>>({});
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

  const groups = useMemo(() => groupByShop(cart.data?.items ?? []), [cart.data]);

  // Основной адрес адресной книги подставляется один раз и не затирает уже введённое.
  const defaultAddressText = useMemo(() => {
    const list = addresses.data ?? [];
    const primary = list.find((item) => item.isDefault) ?? list[0];
    return primary ? formatAddressLine(primary) : '';
  }, [addresses.data]);
  const addressDefaultsApplied = useRef(false);

  useEffect(() => {
    if (!defaultAddressText || addressDefaultsApplied.current) {
      return;
    }
    addressDefaultsApplied.current = true;
    setDelivery((current) => {
      const next: Record<string, DeliveryChoice> = { ...current };
      for (const group of groups) {
        const choice = next[group.shopId] ?? defaultDelivery(group);
        if (choice.method === 'shipping' && choice.address.trim() === '') {
          next[group.shopId] = { ...choice, address: defaultAddressText };
        }
      }
      return next;
    });
  }, [defaultAddressText, groups]);

  if (cart.isPending) {
    return <PageLoading />;
  }
  if (cart.error) {
    return <ErrorBox error={cart.error} />;
  }
  if (!cart.data || cart.data.items.length === 0) {
    return (
      <EmptyState>
        Корзина пуста. <Link to={categoriesPath()}>Перейти в каталог →</Link>
      </EmptyState>
    );
  }

  const shippingTotal = groups.reduce((sum, group) => {
    const choice = delivery[group.shopId] ?? defaultDelivery(group);
    return sum + (choice.method === 'shipping' ? group.shippingPriceMinor : 0);
  }, 0);
  const total = cart.data.itemsTotalMinor + shippingTotal;
  const hasUnavailable = cart.data.hasUnavailable;
  const pending = checkout.isPending;
  const unpaidOrderId = unpaidOrderIdFrom(error);

  function updateDelivery(shopId: string, next: DeliveryChoice) {
    // Переключение на доставку подставляет основной адрес, если поле ещё пустое.
    const normalized: DeliveryChoice =
      next.method === 'shipping' && next.address.trim() === '' && defaultAddressText.length > 0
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

  const submit = handleSubmit(async (values) => {
    setError(null);
    setDeliveryErrors({});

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

    const choices: CheckoutDelivery[] = [];
    const addressErrors: Record<string, string> = {};
    for (const group of groups) {
      const choice = delivery[group.shopId] ?? defaultDelivery(group);
      if (choice.method === 'shipping' && choice.address.trim().length === 0) {
        addressErrors[group.shopId] = `Укажите адрес доставки для «${group.shopName}»`;
        continue;
      }
      choices.push({
        shopId: group.shopId,
        method: choice.method,
        ...(choice.method === 'shipping' ? { address: choice.address.trim() } : {}),
      });
    }
    if (Object.keys(addressErrors).length > 0) {
      setDeliveryErrors(addressErrors);
      const firstShopId = groups.find((group) => addressErrors[group.shopId] !== undefined)?.shopId;
      if (firstShopId) {
        document.getElementById(addressInputId(firstShopId))?.focus();
      }
      return;
    }

    try {
      const response = await checkout.mutateAsync({
        key: idempotencyKey,
        body: {
          contactName: parsed.data.contactName,
          contactPhone: parsed.data.contactPhone,
          delivery: choices,
          ...(parsed.data.notes.length > 0 ? { notes: parsed.data.notes } : {}),
        },
      });
      const first = response.orders[0];
      const confirmation = first?.confirmationUrl;
      if (confirmation) {
        // confirmationUrl задаёт fake-провайдер: `/pay/sbp/...` или `/dev/pay/...`.
        const target = new URL(confirmation, window.location.origin);
        void navigate(`${target.pathname}${target.search}`);
        return;
      }
      void navigate(first ? `/orders/${first.id}` : '/account/orders');
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <div>
        <p className="label-micro">Заказ</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Оформление заказа
        </h1>
        <p className="mt-1 text-sm text-muted">
          Один заказ на бренд. Доставка и самовывоз выбираются отдельно для каждого.
        </p>
      </div>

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
      {hasUnavailable ? (
        <div
          role="status"
          className="rounded-card border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
        >
          В корзине есть недоступные товары. <Link to="/cart">Вернуться в корзину</Link>.
        </div>
      ) : null}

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

      <div className="space-y-4">
        {groups.map((group) => {
          const choice = delivery[group.shopId] ?? defaultDelivery(group);
          return (
            <section
              key={group.shopId}
              className="space-y-4 rounded-card border border-line bg-paper p-5"
            >
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{group.shopName}</h2>
                <span className="text-sm text-muted">
                  {formatMinor(group.itemsTotalMinor)}
                </span>
              </header>

              <ul className="space-y-2 text-sm">
                {group.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-4">
                    <span>
                      {item.title} · {item.variantTitle} × {item.qty}
                    </span>
                    <span>{formatMinor(item.priceMinorSnapshot * item.qty)}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-1 text-sm">
                {group.leadTimeDays !== null ? (
                  <p className="text-muted">Срок изготовления: до {group.leadTimeDays} дн.</p>
                ) : null}
                <p className="whitespace-pre-line">
                  <span className="text-muted">Условия возврата: </span>
                  {group.returnPolicy ?? 'Бренд не указал условия возврата'}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm" htmlFor={`checkout-method-${group.shopId}`}>
                  Получение
                  <select
                    id={`checkout-method-${group.shopId}`}
                    name={`method-${group.shopId}`}
                    value={choice.method}
                    onChange={(event) =>
                      updateDelivery(group.shopId, {
                        ...choice,
                        method: event.target.value === 'pickup' ? 'pickup' : 'shipping',
                      })
                    }
                    className="mt-1 w-full rounded-card border border-line bg-white px-3 py-2 text-ink"
                  >
                    {group.pickupAvailable ? <option value="pickup">Самовывоз</option> : null}
                    <option value="shipping">
                      Доставка
                      {group.shippingPriceMinor === 0
                        ? ' — бесплатно'
                        : ` — ${formatMinor(group.shippingPriceMinor)}`}
                    </option>
                  </select>
                </label>

                {choice.method === 'shipping' ? (
                  <div className="space-y-2" key={`${group.shopId}-address`}>
                    {addresses.data && addresses.data.length > 0 ? (
                      <div className="space-y-1">
                        <label
                          className="block text-sm"
                          htmlFor={`checkout-address-pick-${group.shopId}`}
                        >
                          Сохранённый адрес
                          <select
                            id={`checkout-address-pick-${group.shopId}`}
                            value=""
                            onChange={(event) => {
                              const picked = addresses.data?.find(
                                (item) => item.id === event.target.value,
                              );
                              if (picked) {
                                updateDelivery(group.shopId, {
                                  ...choice,
                                  address: formatAddressLine(picked),
                                });
                              }
                            }}
                            className="mt-1 w-full rounded-card border border-line bg-white px-3 py-2 text-ink"
                          >
                            <option value="">Выбрать из адресной книги</option>
                            {addresses.data.map((item) => (
                              <option key={item.id} value={item.id}>
                                {addressOptionLabel(item)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <Link to="/account/addresses" className="inline-block text-xs">
                          Управлять адресами →
                        </Link>
                      </div>
                    ) : null}
                    <label className="block text-sm" htmlFor={addressInputId(group.shopId)}>
                      Адрес
                      <input
                        id={addressInputId(group.shopId)}
                        name={`address-${group.shopId}`}
                        autoComplete="street-address"
                        aria-invalid={deliveryErrors[group.shopId] ? true : undefined}
                        aria-describedby={
                          deliveryErrors[group.shopId]
                            ? `${addressInputId(group.shopId)}-error`
                            : undefined
                        }
                        value={choice.address}
                        onChange={(event) =>
                          updateDelivery(group.shopId, { ...choice, address: event.target.value })
                        }
                        className="mt-1 w-full rounded-card border border-line px-3 py-2"
                        placeholder="Город, улица, дом, квартира"
                      />
                      {deliveryErrors[group.shopId] ? (
                        <span
                          id={`${addressInputId(group.shopId)}-error`}
                          className="mt-1 block text-xs font-medium text-signal-strong"
                        >
                          {deliveryErrors[group.shopId]}
                        </span>
                      ) : null}
                    </label>
                  </div>
                ) : (
                  <div className="self-end text-sm text-muted">
                    Адрес бренда придёт в заказе после оплаты.
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper p-5">
        <div className="space-y-1 text-sm text-muted">
          <div>Товары: {formatMinor(cart.data.itemsTotalMinor)}</div>
          <div>Доставка: {formatMinor(shippingTotal)}</div>
          <div className="text-2xl font-semibold text-ink">{formatMinor(total)}</div>
        </div>
        <Button type="submit" disabled={pending || hasUnavailable}>
          {pending ? 'Создаём заказы…' : 'Подтвердить и оплатить'}
        </Button>
      </section>
    </form>
  );
}

function defaultDelivery(group: ShopGroup): DeliveryChoice {
  return { method: group.pickupAvailable ? 'pickup' : 'shipping', address: '' };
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

function groupByShop(items: readonly CartItemView[]): ShopGroup[] {
  const groups = new Map<string, ShopGroup>();
  for (const item of items) {
    const current = groups.get(item.shopId);
    if (current) {
      groups.set(item.shopId, {
        ...current,
        returnPolicy: current.returnPolicy ?? item.shopReturnPolicy,
        leadTimeDays: maxLeadTime(current.leadTimeDays, item.leadTimeDays),
        items: [...current.items, item],
        itemsTotalMinor: current.itemsTotalMinor + item.priceMinorSnapshot * item.qty,
      });
      continue;
    }
    groups.set(item.shopId, {
      shopId: item.shopId,
      shopName: item.shopName ?? 'Бренд недоступен',
      shippingPriceMinor: item.shopShippingPriceMinor ?? 0,
      pickupAvailable: item.shopPickupAvailable ?? false,
      returnPolicy: item.shopReturnPolicy,
      leadTimeDays: item.leadTimeDays,
      items: [item],
      itemsTotalMinor: item.priceMinorSnapshot * item.qty,
    });
  }
  return [...groups.values()];
}

/** Заказ ждёт самую долгую позицию бренда: берём максимальный срок изготовления. */
function maxLeadTime(left: number | null, right: number | null): number | null {
  if (left === null) {
    return right;
  }
  if (right === null) {
    return left;
  }
  return Math.max(left, right);
}