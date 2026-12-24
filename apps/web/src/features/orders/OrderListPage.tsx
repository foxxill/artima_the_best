import { Link } from 'react-router';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { AccountNav } from '../profile/AccountNav';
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
      <AccountNav />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-micro">Покупки</p>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
            Мои заказы
          </h1>
          <p className="mt-1 text-sm text-muted">
            Один заказ на бренд: статусы, доставка и отправка видны отдельно.
          </p>
        </div>
        <Link to="/catalog" className="text-sm">
          В каталог →
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState>
          Заказов пока нет. <Link to="/catalog">Перейти в каталог →</Link>
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {items.map((order) => {
            const cover = order.items[0]?.coverUrlSnapshot ?? null;
            return (
              <Link
                key={order.id}
                to={`/orders/${order.id}`}
                className="block rounded-card border border-line bg-paper p-4 no-underline hover:border-ink/40"
              >
                <div className="flex flex-wrap items-center gap-4">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-card bg-line/40">
                    {cover ? (
                      <img
                        src={cover}
                        alt=""
                        width={160}
                        height={160}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-muted">
                        без фото
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-medium">{order.number}</div>
                    <div className="text-sm text-muted">
                      {order.sellerContacts?.name ?? order.shopId} ·{' '}
                      {order.items.length} поз. ·{' '}
                      {new Date(order.createdAt).toLocaleDateString('ru-RU')}
                    </div>
                    <div className="text-xs text-muted">
                      {order.isPickupSnapshot ? 'самовывоз' : 'доставка'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <OrderStatusBadge status={order.status} />
                    <div className="font-semibold tabular-nums">
                      {formatMinor(order.totalMinor)}
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}