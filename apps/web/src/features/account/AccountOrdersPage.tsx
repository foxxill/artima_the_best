import { Link } from 'react-router';
import type { Order, OrderStatus } from '../../api/orders-types';
import { categoriesPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { OrderStatusBadge } from '../orders/OrderStatusBadge';
import { useOrders } from '../orders/queries';

/** Активные заказы: ещё в работе у покупателя или бренда. */
const CURRENT_STATUSES: readonly OrderStatus[] = ['PENDING_PAYMENT', 'PAID', 'SHIPPED'];
/** Архив: полученные, отменённые и возвращённые (возвраты пока недостижимы). */
const ARCHIVED_STATUSES: readonly OrderStatus[] = ['COMPLETED', 'CANCELLED', 'REFUNDED'];

/**
 * Заказы покупателя (этап 1 «Кабинеты v1»): один список делится на «Текущие»
 * и «Завершённые». Раздел «Возвраты» не выделяется, пока `REFUNDED` не достигается.
 */
export function AccountOrdersPage() {
  const orders = useOrders();

  if (orders.isPending) {
    return <PageLoading />;
  }
  if (orders.error) {
    return <ErrorBox error={orders.error} />;
  }

  const items = orders.data ?? [];
  const current = items.filter((order) => CURRENT_STATUSES.includes(order.status));
  const archived = items.filter((order) => ARCHIVED_STATUSES.includes(order.status));

  return (
    <div className="space-y-6">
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
        <Link to={categoriesPath()} className="text-sm">
          В каталог →
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState>
          Заказов пока нет. <Link to={categoriesPath()}>Перейти в каталог →</Link>
        </EmptyState>
      ) : (
        <>
          {current.length > 0 ? <OrderSection title="Текущие" items={current} /> : null}
          {archived.length > 0 ? <OrderSection title="Завершённые" items={archived} /> : null}
        </>
      )}
    </div>
  );
}

function OrderSection({
  title,
  items,
}: {
  readonly title: string;
  readonly items: readonly Order[];
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      <div className="space-y-3">
        {items.map((order) => (
          <OrderCard key={order.id} order={order} />
        ))}
      </div>
    </section>
  );
}

function OrderCard({ order }: { readonly order: Order }) {
  const cover = order.items[0]?.coverUrlSnapshot ?? null;
  return (
    <Link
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
            {order.sellerContacts?.name ?? order.shopId} · {order.items.length} поз. ·{' '}
            {new Date(order.createdAt).toLocaleDateString('ru-RU')}
          </div>
          <div className="text-xs text-muted">
            {order.isPickupSnapshot ? 'самовывоз' : 'доставка'}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <OrderStatusBadge status={order.status} />
          <div className="font-semibold tabular-nums">{formatMinor(order.totalMinor)}</div>
        </div>
      </div>
    </Link>
  );
}
