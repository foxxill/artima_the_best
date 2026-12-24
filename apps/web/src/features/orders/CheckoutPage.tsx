import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../../api/client';
import { getProfile } from '../../api/profile';
import type { CartItemView } from '../../api/cart-types';
import type { CheckoutDelivery } from '../../api/orders-types';
import { formatMinor } from '../../lib/money';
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

export function CheckoutPage() {
  const cart = useCart(true);
  const profile = useQuery({ queryKey: ['profile'], queryFn: getProfile, retry: false });
  const checkout = useCheckout();
  const navigate = useNavigate();
  const [contactName, setContactName] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [delivery, setDelivery] = useState<Record<string, DeliveryChoice>>({});
  const [error, setError] = useState<unknown>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const effectiveName = contactName ?? profile.data?.displayName ?? '';
  const effectivePhone = contactPhone ?? profile.data?.phone ?? '';
  const groups = useMemo(() => groupByShop(cart.data?.items ?? []), [cart.data]);

  if (cart.isPending) {
    return <PageLoading />;
  }
  if (cart.error) {
    return <ErrorBox error={cart.error} />;
  }
  if (!cart.data || cart.data.items.length === 0) {
    return (
      <EmptyState>
        Корзина пуста. <Link to="/catalog">Перейти в каталог →</Link>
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (effectiveName.trim().length < 2) {
      setError(new Error('Укажите имя'));
      return;
    }
    if (effectivePhone.trim().length < 5) {
      setError(new Error('Укажите телефон'));
      return;
    }

    const choices: CheckoutDelivery[] = [];
    for (const group of groups) {
      const choice = delivery[group.shopId] ?? defaultDelivery(group);
      if (choice.method === 'shipping' && choice.address.trim().length === 0) {
        setError(new Error(`Укажите адрес доставки для «${group.shopName}»`));
        return;
      }
      choices.push({
        shopId: group.shopId,
        method: choice.method,
        ...(choice.method === 'shipping' ? { address: choice.address.trim() } : {}),
      });
    }

    try {
      const response = await checkout.mutateAsync({
        key: idempotencyKey,
        body: {
          contactName: effectiveName.trim(),
          contactPhone: effectivePhone.trim(),
          delivery: choices,
          ...(notes.trim().length > 0 ? { notes: notes.trim() } : {}),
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
      void navigate(first ? `/orders/${first.id}` : '/orders');
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Оформление заказа</h1>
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
          className="rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          В корзине есть недоступные товары. <Link to="/cart">Вернуться в корзину</Link>.
        </div>
      ) : null}

      <section className="grid gap-4 rounded-card border border-line bg-paper p-5 sm:grid-cols-2">
        <label className="block text-sm">
          Имя и фамилия
          <input
            value={effectiveName}
            onChange={(event) => setContactName(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="Иван Петров"
          />
        </label>
        <label className="block text-sm">
          Телефон
          <input
            value={effectivePhone}
            onChange={(event) => setContactPhone(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="+7 900 000-00-00"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Комментарий (необязательно)
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={2}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="Пожелания к заказу"
          />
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
                <label className="block text-sm">
                  Получение
                  <select
                    value={choice.method}
                    onChange={(event) =>
                      setDelivery((current) => ({
                        ...current,
                        [group.shopId]: {
                          ...choice,
                          method: event.target.value === 'pickup' ? 'pickup' : 'shipping',
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-card border border-line px-3 py-2"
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
                  <label className="block text-sm">
                    Адрес
                    <input
                      value={choice.address}
                      onChange={(event) =>
                        setDelivery((current) => ({
                          ...current,
                          [group.shopId]: { ...choice, address: event.target.value },
                        }))
                      }
                      className="mt-1 w-full rounded-card border border-line px-3 py-2"
                      placeholder="Город, улица, дом, квартира"
                    />
                  </label>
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
        <button
          type="submit"
          disabled={pending || hasUnavailable}
          className="rounded-card bg-ink px-5 py-2.5 font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
        >
          {pending ? 'Создаём заказы…' : 'Подтвердить и оплатить'}
        </button>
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