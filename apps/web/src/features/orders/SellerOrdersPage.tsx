import { useState } from 'react';
import type { Order } from '../../api/orders-types';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { SellerNav } from '../seller/SellerNav';
import {
  useCancelSellerOrder,
  useSellerOrder,
  useSellerOrders,
  useShipOrder,
} from './queries';
import { OrderStatusBadge } from './OrderStatusBadge';
import { ORDER_STATUS_LABEL } from './status';

type OrderFilter = 'ALL' | 'PAID' | 'SHIPPED' | 'COMPLETED';

const ORDER_FILTERS: ReadonlyArray<{ readonly key: OrderFilter; readonly label: string }> = [
  { key: 'ALL', label: 'Все' },
  { key: 'PAID', label: 'К отправке' },
  { key: 'SHIPPED', label: 'Отправлены' },
  { key: 'COMPLETED', label: 'Завершены' },
];

export function SellerOrdersPage() {
  const orders = useSellerOrders();
  const [filter, setFilter] = useState<OrderFilter>('ALL');

  if (orders.isPending) {
    return <PageLoading />;
  }
  if (orders.error) {
    return <ErrorBox error={orders.error} />;
  }

  const items = orders.data ?? [];
  const visible = filter === 'ALL' ? items : items.filter((order) => order.status === filter);
  const counts: Record<OrderFilter, number> = {
    ALL: items.length,
    PAID: items.filter((order) => order.status === 'PAID').length,
    SHIPPED: items.filter((order) => order.status === 'SHIPPED').length,
    COMPLETED: items.filter((order) => order.status === 'COMPLETED').length,
  };

  return (
    <div className="space-y-6">
      <SellerNav />

      <header className="space-y-1">
        <p className="label-micro">Бренд</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
          Заказы
        </h1>
        <p className="text-sm text-muted">
          Отправляйте оплаченные заказы и отменяйте те, которые не можете выполнить.
        </p>
      </header>

      {items.length === 0 ? (
        <EmptyState>Заказов пока нет.</EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {ORDER_FILTERS.map((item) => (
              <Chip
                key={item.key}
                active={filter === item.key}
                onClick={() => setFilter(item.key)}
              >
                {item.label} · {counts[item.key]}
              </Chip>
            ))}
          </div>

          {visible.length === 0 ? (
            <EmptyState>В этом статусе заказов нет.</EmptyState>
          ) : (
            <div className="space-y-4">
              {visible.map((order) => (
                <SellerOrderCard key={order.id} order={order} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SellerOrderCard({ order }: { order: Order }) {
  const ship = useShipOrder();
  const cancel = useCancelSellerOrder();
  const [carrier, setCarrier] = useState(order.carrierName ?? '');
  const [tracking, setTracking] = useState(order.trackingNumber ?? '');
  const [error, setError] = useState<unknown>(null);
  const [expanded, setExpanded] = useState(false);
  const pending = ship.isPending || cancel.isPending;

  async function submitShip() {
    try {
      await ship.mutateAsync({
        orderId: order.id,
        ...(carrier.trim() ? { carrierName: carrier.trim() } : {}),
        ...(tracking.trim() ? { trackingNumber: tracking.trim() } : {}),
      });
      setError(null);
    } catch (actionError) {
      setError(actionError);
    }
  }

  async function cancelOrder() {
    try {
      await cancel.mutateAsync({ orderId: order.id, reason: 'Отменено продавцом' });
      setError(null);
    } catch (actionError) {
      setError(actionError);
    }
  }

  return (
    <section className="space-y-4 rounded-card border border-line bg-paper p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-semibold">{order.number}</div>
          <div className="text-sm text-muted">
            {new Date(order.createdAt).toLocaleString('ru-RU')} ·{' '}
            {order.isPickupSnapshot ? 'самовывоз' : 'доставка'} ·{' '}
            {order.buyerContacts?.name ?? 'покупатель'}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <OrderStatusBadge status={order.status} />
          <div className="font-semibold">{formatMinor(order.totalMinor)}</div>
        </div>
      </header>

      <ul className="space-y-1 text-sm text-muted">
        {order.items.map((item) => (
          <li key={item.id}>
            {item.titleSnapshot} · {item.variantTitleSnapshot} × {item.qty}
            {item.leadTimeDays > 0 ? ` · срок изготовления ${String(item.leadTimeDays)} дн.` : ''}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Свернуть' : 'Подробнее'}
        </Button>
      </div>

      {expanded ? <SellerOrderDetails orderId={order.id} /> : null}

      {error ? <ErrorBox error={error} /> : null}

      {order.status === 'PAID' ? (
        <div className="space-y-3 rounded-card bg-paper p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              Перевозчик
              <input
                value={carrier}
                onChange={(event) => setCarrier(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="Почта России"
              />
            </label>
            <label className="block text-sm">
              Трек-номер {order.isPickupSnapshot ? '(необязательно)' : ''}
              <input
                value={tracking}
                onChange={(event) => setTracking(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="123456789"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={() => void submitShip()}>
              {ship.isPending ? 'Отправляем…' : 'Отметить отправленным'}
            </Button>
            <Button variant="outline" size="sm" disabled={pending} onClick={() => void cancelOrder()}>
              Отменить заказ
            </Button>
          </div>
        </div>
      ) : null}

      {order.shippingAddress?.line ? (
        <div className="text-sm text-muted">Адрес: {order.shippingAddress.line}</div>
      ) : null}
      {order.trackingNumber ? (
        <div className="text-sm text-muted">
          Трек: {order.carrierName ? `${order.carrierName} · ` : ''}
          {order.trackingNumber}
        </div>
      ) : null}
    </section>
  );
}

/** Детали заказа: грузятся отдельным seller-запросом при раскрытии карточки. */
function SellerOrderDetails({ orderId }: { readonly orderId: string }) {
  const details = useSellerOrder(orderId);

  if (details.isPending) {
    return <p className="text-sm text-muted">Загружаем детали заказа…</p>;
  }
  if (details.error) {
    return <ErrorBox error={details.error} />;
  }
  const order = details.data;
  if (!order) {
    return null;
  }

  return (
    <div className="space-y-3 rounded-card border border-line bg-paper p-4 text-sm">
      <dl className="grid gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-muted">Покупатель</dt>
          <dd>
            {order.buyerContacts?.name ?? '—'}
            {order.buyerContacts?.phone ? ` · ${order.buyerContacts.phone}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Доставка</dt>
          <dd>
            {order.shippingMethodName}
            {order.shippingAddress?.line ? ` · ${order.shippingAddress.line}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Товары</dt>
          <dd className="tabular-nums">{formatMinor(order.itemsTotalMinor)}</dd>
        </div>
        <div>
          <dt className="text-muted">Доставка</dt>
          <dd className="tabular-nums">{formatMinor(order.shippingCostMinor)}</dd>
        </div>
        <div>
          <dt className="text-muted">Комиссия платформы</dt>
          <dd className="tabular-nums">{formatMinor(order.platformFeeMinor)}</dd>
        </div>
        <div>
          <dt className="text-muted">Выплата бренду</dt>
          <dd className="tabular-nums">{formatMinor(order.sellerPayoutMinor)}</dd>
        </div>
      </dl>

      {order.cancelReason ? (
        <p className="text-sm text-signal-strong">Причина отмены: {order.cancelReason}</p>
      ) : null}

      {order.history.length > 0 ? (
        <div>
          <h3 className="label-micro">История</h3>
          <ol className="mt-1 space-y-1 text-muted">
            {order.history.map((entry) => (
              <li key={entry.id}>
                {new Date(entry.createdAt).toLocaleString('ru-RU')} ·{' '}
                {ORDER_STATUS_LABEL[entry.toStatus]}
                {entry.reason ? ` · ${entry.reason}` : ''}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}