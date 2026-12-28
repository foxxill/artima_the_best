import { useState } from 'react';
import { Link } from 'react-router';
import type { CartItemView } from '../../api/cart-types';
import { brandPath, categoriesPath, productPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { buttonClass } from '../../ui/Button';
import {
  useCart,
  useClearCart,
  useRemoveCartItem,
  useUpdateCartQty,
} from './queries';

interface CartGroup {
  readonly shopId: string;
  readonly shopSlug: string | null;
  readonly shopName: string;
  readonly items: CartItemView[];
}

export function CartPage() {
  const cart = useCart(true);
  const updateQty = useUpdateCartQty();
  const removeItem = useRemoveCartItem();
  const clear = useClearCart();
  const [error, setError] = useState<unknown>(null);

  if (cart.isPending) {
    return <PageLoading />;
  }
  if (cart.error) {
    return <ErrorBox error={cart.error} />;
  }

  const data = cart.data;
  if (!data || data.items.length === 0) {
    return (
      <div className="space-y-6">
        <CartHeading />
        <EmptyState>
          Корзина пуста. <Link to={categoriesPath()}>Перейти в каталог →</Link>
        </EmptyState>
      </div>
    );
  }

  const groups = groupByShop(data.items);
  const pending = updateQty.isPending || removeItem.isPending || clear.isPending;

  async function changeQty(item: CartItemView, qty: number) {
    if (qty < 1 || qty > 10) {
      return;
    }
    try {
      await updateQty.mutateAsync({ itemId: item.id, qty });
      setError(null);
    } catch (mutationError) {
      setError(mutationError);
    }
  }

  async function remove(item: CartItemView) {
    try {
      await removeItem.mutateAsync(item.id);
      setError(null);
    } catch (mutationError) {
      setError(mutationError);
    }
  }

  async function clearAll() {
    try {
      await clear.mutateAsync();
      setError(null);
    } catch (mutationError) {
      setError(mutationError);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <CartHeading />
        <button
          type="button"
          disabled={pending}
          onClick={() => void clearAll()}
          className="text-sm text-muted underline hover:text-ink disabled:opacity-50"
        >
          Очистить корзину
        </button>
      </div>

      {error ? <ErrorBox error={error} /> : null}
      {data.hasUnavailable ? (
        <div
          role="status"
          className="rounded-card border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
        >
          Некоторые товары стали недоступны. Удалите их, чтобы перейти к оформлению.
        </div>
      ) : null}

      <div className="space-y-5">
        {groups.map((group) => (
          <section
            key={group.shopId}
            className="space-y-3 rounded-card border border-line bg-paper p-4"
          >
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">
                {group.shopSlug ? (
                  <Link to={brandPath(group.shopSlug)}>{group.shopName}</Link>
                ) : (
                  group.shopName
                )}
              </h2>
              <span className="text-sm text-muted">
                {formatMinor(
                  group.items.reduce(
                    (sum, item) => sum + item.priceMinorSnapshot * item.qty,
                    0,
                  ),
                )}
              </span>
            </header>

            <ul className="divide-y divide-line">
              {group.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-4 py-3">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-card bg-line/40">
                    {item.coverUrl ? (
                      <img
                        src={item.coverUrl}
                        alt={item.title}
                        width={160}
                        height={160}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-muted">
                        Без фото
                      </div>
                    )}
                  </div>

                  <div className="min-w-48 flex-1 space-y-1">
                    <div className="font-medium">
                      {item.isAvailable && item.shopSlug && item.productSlug ? (
                        <Link to={productPath(item.productSlug, item.productId)}>
                          {item.title}
                        </Link>
                      ) : (
                        item.title
                      )}
                    </div>
                    <div className="text-sm text-muted">{item.variantTitle}</div>
                    {!item.isAvailable ? (
                      <div className="text-xs text-amber-700">
                        Недоступен: товар скрыт, снят или закончился
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Уменьшить количество"
                      disabled={pending || item.qty <= 1}
                      onClick={() => void changeQty(item, item.qty - 1)}
                      className="h-8 w-8 rounded-card border border-line text-ink hover:bg-line/30 disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="w-8 text-center text-sm tabular-nums">{item.qty}</span>
                    <button
                      type="button"
                      aria-label="Увеличить количество"
                      disabled={pending || item.qty >= 10}
                      onClick={() => void changeQty(item, item.qty + 1)}
                      className="h-8 w-8 rounded-card border border-line text-ink hover:bg-line/30 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>

                  <div className="w-28 text-right font-medium">
                    {formatMinor(item.priceMinorSnapshot * item.qty)}
                  </div>

                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void remove(item)}
                    className="text-sm text-muted underline hover:text-ink disabled:opacity-50"
                  >
                    Удалить
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper p-4">
        <div>
          <div className="text-sm text-muted">Итого</div>
          <div className="text-2xl font-semibold">{formatMinor(data.itemsTotalMinor)}</div>
        </div>
        <div className="text-right">
          {data.hasUnavailable ? (
            <span
              aria-disabled="true"
              className={buttonClass('primary', 'md', 'pointer-events-none opacity-50')}
            >
              Оформить заказ
            </span>
          ) : (
            <Link to="/checkout" className={buttonClass('primary', 'md')}>
              Оформить заказ
            </Link>
          )}
          <p className="mt-1 text-xs text-muted">
            {data.hasUnavailable
              ? 'Сначала удалите недоступные товары.'
              : 'Один заказ на каждый бренд.'}
          </p>
        </div>
      </section>
    </div>
  );
}

function CartHeading() {
  return (
    <div>
      <p className="label-micro">Покупки</p>
      <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">Корзина</h1>
    </div>
  );
}

function groupByShop(items: readonly CartItemView[]): CartGroup[] {
  const groups = new Map<string, CartGroup>();
  for (const item of items) {
    const current = groups.get(item.shopId);
    if (current) {
      current.items.push(item);
      continue;
    }
    groups.set(item.shopId, {
      shopId: item.shopId,
      shopSlug: item.shopSlug,
      shopName: item.shopName ?? 'Бренд недоступен',
      items: [item],
    });
  }
  return [...groups.values()];
}