import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getAdminOrder, getBrandReview, listAdminOrders, listBrandQueue } from '../../api/admin';
import type { Order, OrderStatus } from '../../api/orders-types';
import type { AdminOrderSummary } from '../../api/types';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { OrderStatusBadge } from '../orders/OrderStatusBadge';
import { ORDER_STATUS_LABEL } from '../orders/status';

const PAGE_SIZE = 20;

const STATUS_FILTERS: readonly OrderStatus[] = [
  'PENDING_PAYMENT',
  'PAID',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
];

const ACTOR_LABEL: Readonly<Record<'BUYER' | 'SELLER' | 'ADMIN' | 'SYSTEM', string>> = {
  BUYER: 'Покупатель',
  SELLER: 'Бренд',
  ADMIN: 'Администратор',
  SYSTEM: 'Система',
};

interface OrderFilters {
  readonly q?: string;
  readonly status?: OrderStatus;
  readonly shopId?: string;
}

function formatDateTime(value: string | null): string {
  if (!value) {
    return '—';
  }
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

/**
 * Раздел «Заказы» (этап 6 «Демо v2», только `ADMIN`): поиск по номеру, фильтры статуса,
 * бренда и покупателя (`buyerUserId` из query-параметра), список с keyset-пагинацией
 * и карточка заказа. Только чтение: статусы и оплату из админки не меняем.
 */
export function AdminOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const buyerUserId = searchParams.get('buyerUserId') ?? undefined;
  const [qDraft, setQDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<'' | OrderStatus>('');
  const [shopDraft, setShopDraft] = useState('');
  const [filters, setFilters] = useState<OrderFilters>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const brands = useQuery({
    queryKey: ['admin-brands', 'ACTIVE'] as const,
    queryFn: () => listBrandQueue('ACTIVE'),
  });
  const brandOptions = brands.data ?? [];

  const orders = useInfiniteQuery({
    queryKey: ['admin-orders', filters, buyerUserId ?? null] as const,
    queryFn: ({ pageParam }) =>
      listAdminOrders({
        ...filters,
        ...(buyerUserId ? { buyerUserId } : {}),
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
  const items = orders.data?.pages.flatMap((page) => page.items) ?? [];

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = qDraft.trim();
    setSelectedId(null);
    setFilters({
      ...(q ? { q } : {}),
      ...(statusDraft ? { status: statusDraft } : {}),
      ...(shopDraft ? { shopId: shopDraft } : {}),
    });
  }

  function clearBuyerFilter() {
    if (!buyerUserId) {
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete('buyerUserId');
    setSelectedId(null);
    setSearchParams(next);
  }

  function resetFilters() {
    setQDraft('');
    setStatusDraft('');
    setShopDraft('');
    setFilters({});
    setSelectedId(null);
    clearBuyerFilter();
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Заказы
        </h2>
        <p className="mt-1 text-sm text-muted">
          Все заказы площадки: позиции, суммы, доставка и история. Режим чтения — статусы и
          оплату из админки не меняем.
        </p>
      </div>

      <form
        onSubmit={applyFilters}
        className="grid gap-3 rounded-card border border-line bg-paper p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_200px_auto]"
      >
        <label className="block text-sm">
          Номер заказа
          <input
            value={qDraft}
            aria-label="Номер заказа"
            placeholder="ART-2026-000123"
            maxLength={40}
            onChange={(event) => setQDraft(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Статус
          <select
            value={statusDraft}
            aria-label="Статус"
            onChange={(event) => setStatusDraft(event.target.value as '' | OrderStatus)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          >
            <option value="">Все</option>
            {STATUS_FILTERS.map((status) => (
              <option key={status} value={status}>
                {ORDER_STATUS_LABEL[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Бренд
          <select
            value={shopDraft}
            aria-label="Бренд"
            onChange={(event) => setShopDraft(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          >
            <option value="">Все</option>
            {brandOptions.map((item) => (
              <option key={item.shop.id} value={item.shop.id}>
                {item.shop.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <Button type="submit">Найти</Button>
          <Button type="button" variant="outline" onClick={resetFilters}>
            Сбросить
          </Button>
        </div>
      </form>

      {buyerUserId ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-card border border-ink px-3 py-1">
            Покупатель: <span className="break-all font-medium">{buyerUserId}</span>
          </span>
          <Button variant="outline" size="sm" onClick={clearBuyerFilter}>
            Убрать фильтр покупателя
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-3">
          {orders.isPending ? (
            <PageLoading />
          ) : orders.error ? (
            <ErrorBox error={orders.error} />
          ) : items.length === 0 ? (
            <EmptyState>Заказы не найдены — измените запрос или фильтры.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {items.map((order) => (
                <OrderRow
                  key={order.id}
                  order={order}
                  selected={order.id === selectedId}
                  onOpen={() => setSelectedId(order.id)}
                />
              ))}
            </ul>
          )}

          {orders.hasNextPage ? (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void orders.fetchNextPage()}
                disabled={orders.isFetchingNextPage}
              >
                {orders.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
              </Button>
            </div>
          ) : null}
        </div>

        <div>
          {selectedId ? (
            <OrderDetail orderId={selectedId} />
          ) : (
            <EmptyState>Выберите заказ в списке, чтобы открыть карточку.</EmptyState>
          )}
        </div>
      </div>
    </section>
  );
}

interface OrderRowProps {
  readonly order: AdminOrderSummary;
  readonly selected: boolean;
  readonly onOpen: () => void;
}

/** Строка списка заказов: номер, статус, сумма, покупатель, бренд и дата. */
function OrderRow({ order, selected, onOpen }: OrderRowProps) {
  const buyer = order.buyerContacts;
  return (
    <li
      className={`rounded-card border p-3 ${
        selected ? 'border-ink bg-paper' : 'border-line bg-paper'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{order.number}</span>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="text-xs text-muted">
            {buyer ? `${buyer.name} · ${buyer.phone}` : 'контакты не сохранены'}
          </p>
          <p className="text-xs text-muted">
            бренд:{' '}
            <Link
              to={`/admin/brands/${encodeURIComponent(order.shopId)}`}
              className="underline underline-offset-4 hover:text-signal-strong"
            >
              {order.shopName ?? order.shopId}
            </Link>{' '}
            · {formatDateTime(order.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold tabular-nums">{formatMinor(order.totalMinor)}</span>
          <Button
            variant="outline"
            size="sm"
            aria-label={`Открыть заказ ${order.number}`}
            onClick={onOpen}
          >
            Открыть
          </Button>
        </div>
      </div>
    </li>
  );
}

/** Карточка заказа: позиции, суммы, доставка, трек, история и ссылки на бренд и покупателей. */
function OrderDetail({ orderId }: { readonly orderId: string }) {
  const detail = useQuery({
    queryKey: ['admin-order', orderId] as const,
    queryFn: () => getAdminOrder(orderId),
  });
  const shopId = detail.data?.shopId;
  const brand = useQuery({
    queryKey: ['admin-order-brand', shopId ?? ''] as const,
    queryFn: () => getBrandReview(shopId ?? ''),
    enabled: Boolean(shopId),
    retry: false,
  });

  if (detail.isPending) {
    return <PageLoading />;
  }
  if (detail.error) {
    return <ErrorBox error={detail.error} />;
  }

  const order: Order = detail.data;
  const brandName = brand.data?.shop.name ?? null;

  return (
    <section
      aria-label={`Карточка заказа ${order.number}`}
      className="space-y-4 rounded-card border border-line bg-paper p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-extrabold uppercase tracking-[-0.02em]">
          {order.number}
        </h3>
        <OrderStatusBadge status={order.status} />
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">Покупатель</dt>
          <dd>
            {order.buyerContacts
              ? `${order.buyerContacts.name} · ${order.buyerContacts.phone}`
              : 'контакты не сохранены'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Бренд</dt>
          <dd>
            <Link
              to={`/admin/brands/${encodeURIComponent(order.shopId)}`}
              className="underline underline-offset-4 hover:text-signal-strong"
            >
              {brandName ?? order.shopId}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Создан</dt>
          <dd>{formatDateTime(order.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Оплачен</dt>
          <dd>{formatDateTime(order.paidAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Отправлен</dt>
          <dd>{formatDateTime(order.shippedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Получен</dt>
          <dd>{formatDateTime(order.completedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Доставка</dt>
          <dd>
            {order.isPickupSnapshot ? 'Самовывоз' : 'Доставка'}
            {order.shippingAddress?.line ? ` · ${order.shippingAddress.line}` : ''}
            {order.shippingNotes ? ` · ${order.shippingNotes}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Трек</dt>
          <dd>
            {order.trackingNumber
              ? `${order.carrierName ? `${order.carrierName} · ` : ''}${order.trackingNumber}`
              : '—'}
          </dd>
        </div>
      </dl>

      {order.cancelReason ? (
        <p className="text-sm text-signal-strong">Причина отмены: {order.cancelReason}</p>
      ) : null}

      <div className="flex flex-wrap gap-4 text-sm">
        {order.buyerUserId ? (
          <Link
            to={`/admin/orders?buyerUserId=${encodeURIComponent(order.buyerUserId)}`}
            className="font-bold underline underline-offset-4 hover:text-signal-strong"
          >
            Заказы покупателя →
          </Link>
        ) : (
          // Гостевой заказ (этап 6.5): аккаунта ещё нет, фильтр по покупателю недоступен.
          <span className="text-muted">Гостевой заказ — аккаунт не привязан</span>
        )}
        <Link to="/admin/buyers" className="font-bold underline underline-offset-4">
          Покупатели →
        </Link>
      </div>

      <div>
        <h4 className="label-micro">Позиции</h4>
        <ul className="mt-2 space-y-2">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-start gap-3 text-sm">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-card bg-line/40">
                {item.coverUrlSnapshot ? (
                  <img
                    src={item.coverUrlSnapshot}
                    alt=""
                    width={96}
                    height={96}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-[10px] text-muted">
                    без фото
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{item.titleSnapshot}</div>
                <div className="text-xs text-muted">
                  {item.variantTitleSnapshot} · {item.qty} шт. ×{' '}
                  {formatMinor(item.unitPriceMinor)}
                </div>
              </div>
              <div className="font-semibold tabular-nums">
                {formatMinor(item.lineTotalMinor)}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <dl className="grid gap-2 rounded-card bg-line/20 p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">Товары</dt>
          <dd className="tabular-nums">{formatMinor(order.itemsTotalMinor)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Доставка</dt>
          <dd className="tabular-nums">{formatMinor(order.shippingCostMinor)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Итого</dt>
          <dd className="font-semibold tabular-nums">{formatMinor(order.totalMinor)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Комиссия платформы</dt>
          <dd className="tabular-nums">{formatMinor(order.platformFeeMinor)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Выплата бренду</dt>
          <dd className="tabular-nums">{formatMinor(order.sellerPayoutMinor)}</dd>
        </div>
      </dl>

      {order.history.length > 0 ? (
        <div>
          <h4 className="label-micro">История</h4>
          <ol className="mt-1 space-y-1 text-sm text-muted">
            {order.history.map((entry) => (
              <li key={entry.id}>
                {formatDateTime(entry.createdAt)} · {ORDER_STATUS_LABEL[entry.toStatus]} ·{' '}
                {ACTOR_LABEL[entry.actorType]}
                {entry.reason ? ` · ${entry.reason}` : ''}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <p className="text-xs text-muted">
        Режим чтения: статусы, оплату и возвраты из админки не меняем.
      </p>
    </section>
  );
}