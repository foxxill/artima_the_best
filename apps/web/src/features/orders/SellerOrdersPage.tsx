import { useState } from 'react';
import { Link } from 'react-router';
import type { Order } from '../../api/orders-types';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useCancelOrder, useSellerOrders, useShipOrder } from './queries';
import { OrderStatusBadge } from './OrderStatusBadge';

export function SellerOrdersPage() {
  const orders = useSellerOrders();

  if (orders.isPending) {
    return <PageLoading />;
  }
  if (orders.error) {
    return <ErrorBox error={orders.error} />;
  }

  const items = orders.data ?? [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Заказы мастерской</h1>
          <p className="mt-1 text-sm text-stone-500">
            Отправляйте оплаченные заказы и отменяйте те, которые не можете выполнить.
          </p>
        </div>
        <Link to="/seller" className="text-sm">
          ← Кабинет
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState>Заказов пока нет.</EmptyState>
      ) : (
        <div className="space-y-4">
          {items.map((order) => (
            <SellerOrderCard key={order.id} order={order} />
          ))}
        </div>
      )}
    </div>
  );
}

function SellerOrderCard({ order }: { order: Order }) {
  const ship = useShipOrder();
  const cancel = useCancelOrder();
  const [carrier, setCarrier] = useState(order.carrierName ?? '');
  const [tracking, setTracking] = useState(order.trackingNumber ?? '');
  const [error, setError] = useState<unknown>(null);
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
    <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-semibold">{order.number}</div>
          <div className="text-sm text-stone-500">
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

      <ul className="space-y-1 text-sm text-stone-600">
        {order.items.map((item) => (
          <li key={item.id}>
            {item.titleSnapshot} · {item.variantTitleSnapshot} × {item.qty}
          </li>
        ))}
      </ul>

      {error ? <ErrorBox error={error} /> : null}

      {order.status === 'PAID' ? (
        <div className="space-y-3 rounded-lg bg-stone-50 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              Перевозчик
              <input
                value={carrier}
                onChange={(event) => setCarrier(event.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
                placeholder="Почта России"
              />
            </label>
            <label className="block text-sm">
              Трек-номер {order.isPickupSnapshot ? '(необязательно)' : ''}
              <input
                value={tracking}
                onChange={(event) => setTracking(event.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
                placeholder="123456789"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => void submitShip()}
              className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
            >
              {ship.isPending ? 'Отправляем…' : 'Отметить отправленным'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => void cancelOrder()}
              className="rounded-md border border-stone-300 px-4 py-2 text-sm hover:bg-stone-100 disabled:opacity-50"
            >
              Отменить заказ
            </button>
          </div>
        </div>
      ) : null}

      {order.shippingAddress?.line ? (
        <div className="text-sm text-stone-600">Адрес: {order.shippingAddress.line}</div>
      ) : null}
      {order.trackingNumber ? (
        <div className="text-sm text-stone-600">
          Трек: {order.carrierName ? `${order.carrierName} · ` : ''}
          {order.trackingNumber}
        </div>
      ) : null}
    </section>
  );
}