import { useState } from 'react';
import { Link } from 'react-router';
import type {
  CartChangeView,
  CartGroupView,
  CartItemChange,
  CartItemView,
} from '../../api/cart-types';
import { brandPath, categoriesPath, productPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { buttonClass } from '../../ui/Button';
import { FavoriteButton } from '../community/FavoriteButton';
import {
  useCart,
  useClearCart,
  useConfirmCartPrices,
  useRemoveCartItem,
  useUpdateCartQty,
} from './queries';

const CHANGE_LABEL: Record<CartItemChange, string> = {
  PRICE_CHANGED: 'Цена изменилась',
  PRODUCT_GONE: 'Товар больше не продаётся',
  UNAVAILABLE: 'Недостаточно остатка',
  SHOP_ON_VACATION: 'Бренд в отпуске',
  SHOP_CLOSING: 'Бренд закрывается',
  SHOP_SUSPENDED: 'Бренд приостановлен',
};

const GROUP_REASON_LABEL: Record<string, string> = {
  SHOP_ON_VACATION: 'Бренд в отпуске и временно не принимает заказы.',
  SHOP_CLOSING: 'Бренд закрывается и не принимает новые заказы.',
  SHOP_SUSPENDED: 'Бренд приостановлен — заказы недоступны.',
};

export function CartPage() {
  const cart = useCart();
  const updateQty = useUpdateCartQty();
  const removeItem = useRemoveCartItem();
  const clear = useClearCart();
  const confirmPrices = useConfirmCartPrices();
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

  const pending =
    updateQty.isPending || removeItem.isPending || clear.isPending || confirmPrices.isPending;
  const blocked = data.hasUnavailable || data.requiresPriceConfirmation;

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

  async function confirmNewPrices() {
    try {
      await confirmPrices.mutateAsync(undefined);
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

      {data.ordersWarning ? (
        <div
          role="status"
          className="rounded-card border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
        >
          {data.ordersWarning}
        </div>
      ) : null}

      {data.changes.length > 0 ? (
        <section
          aria-label="Изменения в корзине"
          className="space-y-2 rounded-card border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
        >
          <h2 className="font-semibold">Что изменилось</h2>
          <ul className="space-y-1">
            {data.changes.map((change) => (
              <li key={`${change.itemId}-${change.kind}`}>{describeChange(change)}</li>
            ))}
          </ul>
          {data.requiresPriceConfirmation ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => void confirmNewPrices()}
              className={buttonClass('outline', 'sm')}
            >
              Подтвердить новые цены
            </button>
          ) : null}
        </section>
      ) : null}

      <div className="space-y-5">
        {data.groups.map((group) => (
          <CartGroup key={group.shopId} group={group} pending={pending} onChangeQty={changeQty} onRemove={remove} />
        ))}
      </div>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper p-4">
        <div>
          <div className="text-sm text-muted">Итого</div>
          <div className="text-2xl font-semibold">{formatMinor(data.itemsTotalMinor)}</div>
        </div>
        <div className="text-right">
          {blocked ? (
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
              : data.requiresPriceConfirmation
                ? 'Подтвердите новые цены, чтобы продолжить.'
                : 'Один заказ на каждый бренд.'}
          </p>
        </div>
      </section>
    </div>
  );
}

interface CartGroupProps {
  readonly group: CartGroupView;
  readonly pending: boolean;
  readonly onChangeQty: (item: CartItemView, qty: number) => Promise<void>;
  readonly onRemove: (item: CartItemView) => Promise<void>;
}

/** Группа корзины = бренд (`CRT-01`): подитог, доставка, срок и доступность. */
function CartGroup({ group, pending, onChangeQty, onRemove }: CartGroupProps) {
  return (
    <section className="space-y-3 rounded-card border border-line bg-paper p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {group.shopSlug ? (
            <Link to={brandPath(group.shopSlug)}>{group.shopName}</Link>
          ) : (
            (group.shopName ?? 'Бренд недоступен')
          )}
        </h2>
        <span className="text-sm text-muted">{formatMinor(group.itemsTotalMinor)}</span>
      </header>

      <p className="text-xs text-muted">
        {group.shippingPriceMinor === null
          ? 'Доставка рассчитывается на оформлении.'
          : group.shippingPriceMinor === 0
            ? 'Доставка бесплатно.'
            : `Доставка от ${formatMinor(group.shippingPriceMinor)}.`}
        {group.pickupAvailable ? ' Доступен самовывоз.' : ''}
        {group.leadTimeDays !== null ? ` Срок изготовления до ${group.leadTimeDays} дн.` : ''}
      </p>

      {group.unavailableReason ? (
        <p role="status" className="text-xs text-signal-strong">
          {GROUP_REASON_LABEL[group.unavailableReason]}
        </p>
      ) : null}

      <ul className="divide-y divide-line">
        {group.items.map((item) => (
          <CartItemRow
            key={item.id}
            item={item}
            pending={pending}
            onChangeQty={onChangeQty}
            onRemove={onRemove}
          />
        ))}
      </ul>
    </section>
  );
}

interface CartItemRowProps {
  readonly item: CartItemView;
  readonly pending: boolean;
  readonly onChangeQty: (item: CartItemView, qty: number) => Promise<void>;
  readonly onRemove: (item: CartItemView) => Promise<void>;
}

function CartItemRow({ item, pending, onChangeQty, onRemove }: CartItemRowProps) {
  return (
    <li className="flex flex-wrap items-center gap-4 py-3">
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
          <div className="flex h-full items-center justify-center text-xs text-muted">Без фото</div>
        )}
      </div>

      <div className="min-w-48 flex-1 space-y-1">
        <div className="font-medium">
          {item.isAvailable && item.shopSlug && item.productSlug ? (
            <Link to={productPath(item.productSlug, item.productId)}>{item.title}</Link>
          ) : (
            item.title
          )}
        </div>
        <div className="text-sm text-muted">{item.variantTitle}</div>
        {item.change ? (
          <div className="text-xs text-amber-700">{CHANGE_LABEL[item.change]}</div>
        ) : null}
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Уменьшить количество"
          disabled={pending || item.qty <= 1}
          onClick={() => void onChangeQty(item, item.qty - 1)}
          className="h-8 w-8 rounded-card border border-line text-ink hover:bg-line/30 disabled:opacity-40"
        >
          −
        </button>
        <span className="w-8 text-center text-sm tabular-nums">{item.qty}</span>
        <button
          type="button"
          aria-label="Увеличить количество"
          disabled={pending || item.qty >= 10}
          onClick={() => void onChangeQty(item, item.qty + 1)}
          className="h-8 w-8 rounded-card border border-line text-ink hover:bg-line/30 disabled:opacity-40"
        >
          +
        </button>
      </div>

      <div className="w-32 text-right">
        {item.priceChanged ? (
          <>
            <div className="text-xs text-muted line-through">
              {formatMinor(item.priceMinorAdded * item.qty)}
            </div>
            <div className="font-medium">{formatMinor(item.priceMinorSnapshot * item.qty)}</div>
          </>
        ) : (
          <div className="font-medium">{formatMinor(item.priceMinorSnapshot * item.qty)}</div>
        )}
      </div>

      <FavoriteButton productId={item.productId} />

      <button
        type="button"
        disabled={pending}
        onClick={() => void onRemove(item)}
        className="text-sm text-muted underline hover:text-ink disabled:opacity-50"
      >
        Удалить
      </button>
    </li>
  );
}

function describeChange(change: CartChangeView): string {
  switch (change.kind) {
    case 'PRICE_CHANGED':
      return `«${change.title}»: цена изменилась с ${formatMinor(change.priceMinorAdded ?? 0)} на ${formatMinor(change.priceMinorCurrent ?? 0)}.`;
    case 'PRODUCT_GONE':
      return `«${change.title}» больше не продаётся — удалите позицию.`;
    case 'UNAVAILABLE':
      return `«${change.title}»: недостаточно остатка.`;
    case 'SHOP_ON_VACATION':
      return `«${change.title}»: бренд в отпуске и временно не принимает заказы.`;
    case 'SHOP_CLOSING':
      return `«${change.title}»: бренд закрывается и не принимает новые заказы.`;
    case 'SHOP_SUSPENDED':
      return `«${change.title}»: бренд приостановлен.`;
  }
}

function CartHeading() {
  return (
    <div>
      <p className="label-micro">Покупки</p>
      <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">Корзина</h1>
    </div>
  );
}
