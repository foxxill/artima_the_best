import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { CartGroupView } from '../../api/cart-types';
import { categoriesPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useCart } from '../cart/queries';
import { useCheckout } from './queries';

interface GuestDelivery {
  readonly method: 'pickup' | 'shipping';
  readonly address: string;
}

/**
 * Гостевой checkout (`CRT-06`, `COM-02`, этап 6.5): аккаунт не нужен, но email
 * обязателен — на него придёт ссылка отслеживания заказа (`ORD-05`).
 */
export function GuestCheckout() {
  const cart = useCart();
  const checkout = useCheckout();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [delivery, setDelivery] = useState<Record<string, GuestDelivery>>({});
  const [error, setError] = useState<unknown>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  if (cart.isPending) {
    return <PageLoading />;
  }
  if (cart.error) {
    return <ErrorBox error={cart.error} />;
  }
  const groups = cart.data?.groups ?? [];
  if (groups.length === 0) {
    return (
      <EmptyState>
        Корзина пуста. <Link to={categoriesPath()}>Перейти в каталог →</Link>
      </EmptyState>
    );
  }

  function choiceFor(group: CartGroupView): GuestDelivery {
    return (
      delivery[group.shopId] ?? {
        method: group.pickupAvailable === false ? 'shipping' : 'pickup',
        address: '',
      }
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      const response = await checkout.mutateAsync({
        key: idempotencyKey,
        body: {
          buyerEmail: email.trim(),
          contactName: name.trim(),
          contactPhone: phone.trim(),
          ...(notes.trim().length > 0 ? { notes: notes.trim() } : {}),
          delivery: groups.map((group) => {
            const choice = choiceFor(group);
            return {
              shopId: group.shopId,
              method: choice.method,
              ...(choice.method === 'shipping' ? { address: choice.address.trim() } : {}),
            };
          }),
        },
      });
      const first = response.orders[0];
      const confirmation = first?.confirmationUrl;
      if (confirmation) {
        const target = new URL(confirmation, window.location.origin);
        void navigate(`${target.pathname}${target.search}`);
        return;
      }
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
          Оформление без аккаунта
        </h1>
        <p className="mt-1 text-sm text-muted">
          Один заказ на бренд. Ссылка для отслеживания придёт на email — аккаунт не обязателен.
        </p>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      <form onSubmit={submit} className="space-y-5" noValidate>
        <section className="grid gap-4 rounded-card border border-line bg-paper p-5 sm:grid-cols-2">
          <label className="block text-sm sm:col-span-2" htmlFor="guest-email">
            Email для отслеживания заказа
            <input
              id="guest-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="you@example.com"
            />
          </label>
          <label className="block text-sm" htmlFor="guest-name">
            Имя и фамилия
            <input
              id="guest-name"
              autoComplete="name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Иван Петров"
            />
          </label>
          <label className="block text-sm" htmlFor="guest-phone">
            Телефон
            <input
              id="guest-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="+7 900 000-00-00"
            />
          </label>
          <label className="block text-sm sm:col-span-2" htmlFor="guest-notes">
            Комментарий (необязательно)
            <textarea
              id="guest-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Пожелания к заказу"
            />
          </label>
        </section>

        {groups.map((group) => {
          const choice = choiceFor(group);
          return (
            <section
              key={group.shopId}
              className="space-y-3 rounded-card border border-line bg-paper p-5"
            >
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{group.shopName ?? group.shopId}</h2>
                <span className="text-sm text-muted">{formatMinor(group.itemsTotalMinor)}</span>
              </header>
              <label className="block text-sm" htmlFor={`guest-method-${group.shopId}`}>
                Получение
                <select
                  id={`guest-method-${group.shopId}`}
                  value={choice.method}
                  onChange={(event) =>
                    setDelivery((current) => ({
                      ...current,
                      [group.shopId]: {
                        method: event.target.value === 'shipping' ? 'shipping' : 'pickup',
                        address: choice.address,
                      },
                    }))
                  }
                  className="mt-1 w-full rounded-card border border-line bg-white px-3 py-2 text-ink"
                >
                  <option value="pickup" disabled={group.pickupAvailable === false}>
                    Самовывоз
                  </option>
                  <option value="shipping">Доставка</option>
                </select>
              </label>
              {choice.method === 'shipping' ? (
                <label className="block text-sm" htmlFor={`guest-address-${group.shopId}`}>
                  Адрес доставки
                  <input
                    id={`guest-address-${group.shopId}`}
                    autoComplete="street-address"
                    required
                    value={choice.address}
                    onChange={(event) =>
                      setDelivery((current) => ({
                        ...current,
                        [group.shopId]: { method: 'shipping', address: event.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded-card border border-line px-3 py-2"
                    placeholder="Город, улица, дом, квартира"
                  />
                </label>
              ) : null}
            </section>
          );
        })}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/cart" className="text-sm text-muted">
            ← Вернуться в корзину
          </Link>
          <Button type="submit" disabled={checkout.isPending}>
            {checkout.isPending ? 'Создаём заказы…' : 'Подтвердить и оплатить'}
          </Button>
        </div>
      </form>
    </div>
  );
}
