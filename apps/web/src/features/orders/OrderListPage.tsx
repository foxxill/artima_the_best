import { Link } from 'react-router';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useOrders } from './queries';
import { OrderStatusBadge } from './OrderStatusBadge';

export function OrderListPage() {
  const orders = useOrders();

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
        <h1 className="font-display text-2xl font-semibold tracking-tight">Мои заказы</h1>
        <Link to="/catalog" className="text-sm">
          В каталог →
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState>Заказов пока нет.</EmptyState>
      ) : (
        <div className="space-y-3">
          {items.map((order) => (
            <Link
              key={order.id}
              to={`/orders/${order.id}`}
              className="block rounded-card border border-line bg-paper p-4 no-underline hover:border-line"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="font-medium">{order.number}</div>
                  <div className="text-sm text-muted">
                    {order.sellerContacts?.name ?? order.shopId} ·{' '}
                    {order.isPickupSnapshot ? 'самовывоз' : 'доставка'} ·{' '}
                    {new Date(order.createdAt).toLocaleString('ru-RU')}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <OrderStatusBadge status={order.status} />
                  <div className="font-semibold">{formatMinor(order.totalMinor)}</div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}