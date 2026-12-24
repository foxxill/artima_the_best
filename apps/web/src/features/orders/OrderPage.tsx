import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { formatMinor } from '../../lib/money';
import { Button, buttonClass } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { useCancelOrder, useCompleteOrder, useOrder } from './queries';
import { OrderStatusBadge } from './OrderStatusBadge';
import { ORDER_STATUS_LABEL } from './status';

export function OrderPage() {
  const { id } = useParams();
  const order = useOrder(id);
  const cancel = useCancelOrder();
  const complete = useCompleteOrder();
  const [error, setError] = useState<unknown>(null);

  if (order.isPending) {
    return <PageLoading />;
  }
  if (order.error) {
    return <ErrorBox error={order.error} />;
  }
  if (!order.data) {
    return <ErrorBox error={new Error('Заказ не найден')} />;
  }

  const data = order.data;
  const pending = cancel.isPending || complete.isPending;

  async function cancelOrder() {
    try {
      await cancel.mutateAsync({ orderId: data.id, reason: 'Отменено покупателем' });
      setError(null);
    } catch (actionError) {
      setError(actionError);
    }
  }

  async function completeOrder() {
    try {
      await complete.mutateAsync(data.id);
      setError(null);
    } catch (actionError) {
      setError(actionError);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/account/orders" className="text-sm text-muted">
            ← Мои заказы
          </Link>
          <p className="label-micro mt-2">Заказ</p>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em] tabular-nums">
            {data.number}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {data.sellerContacts?.name ?? data.shopId} ·{' '}
            {new Date(data.createdAt).toLocaleString('ru-RU')}
          </p>
        </div>
        <OrderStatusBadge status={data.status} />
      </div>

      {error ? <ErrorBox error={error} /> : null}

      {data.status === 'PENDING_PAYMENT' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-status-pending-border bg-status-pending-bg p-4 text-sm text-status-pending-text">
          <span>Заказ ждёт оплаты. Оплатите через СБП — это демонстрационный режим.</span>
          <Link
            to={`/pay/sbp/${data.id}`}
            className="rounded-card border border-status-pending-border bg-paper px-3 py-1.5 font-medium text-ink no-underline"
          >
            Перейти к оплате
          </Link>
        </div>
      ) : null}

      {data.status === 'CANCELLED' && data.cancelReason ? (
        <div className="rounded-card border border-line bg-paper p-4 text-sm text-muted">
          Причина отмены: {data.cancelReason}
        </div>
      ) : null}
<div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <section className="space-y-4 rounded-card border border-line bg-paper p-5">
          <h2 className="font-semibold">Состав заказа</h2>
          <ul className="divide-y divide-line">
            {data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-4 py-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-card bg-line/40">
                  {item.coverUrlSnapshot ? (
                    <img
                      src={item.coverUrlSnapshot}
                      alt={item.titleSnapshot}
                      width={160}
                      height={160}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-40 flex-1">
                  <div className="font-medium">{item.titleSnapshot}</div>
                  <div className="text-sm text-muted">
                    {item.variantTitleSnapshot} × {item.qty}
                  </div>
                  {item.leadTimeDays > 0 ? (
                    <div className="text-xs text-muted">
                      Изготовление: {item.leadTimeDays} дн.
                    </div>
                  ) : null}
                </div>
                <div className="font-medium">{formatMinor(item.lineTotalMinor)}</div>
              </li>
            ))}
          </ul>
        </section>

        <aside className="space-y-4">
          <section className="space-y-2 rounded-card border border-line bg-paper p-5 text-sm">
            <h2 className="font-semibold">Оплата</h2>
            <Row label="Товары" value={formatMinor(data.itemsTotalMinor)} />
            <Row label="Доставка" value={formatMinor(data.shippingCostMinor)} />
            <div className="border-t border-line pt-2">
              <Row label="Итого" value={formatMinor(data.totalMinor)} strong />
            </div>
            <div className="pt-2 text-xs text-muted">
              Комиссия платформы: {formatMinor(data.platformFeeMinor)}
            </div>
          </section>

          <section className="space-y-2 rounded-card border border-line bg-paper p-5 text-sm">
            <h2 className="font-semibold">
              {data.isPickupSnapshot ? 'Самовывоз' : 'Доставка'}
            </h2>
            <div>{data.shippingMethodName}</div>
            {data.shippingAddress?.line ? <div>{data.shippingAddress.line}</div> : null}
            {data.carrierName ? <div>Перевозчик: {data.carrierName}</div> : null}
            {data.trackingNumber ? <div>Трек: {data.trackingNumber}</div> : null}
            {data.sellerContacts ? (
              <div className="border-t border-line pt-2 text-muted">
                <div>{data.sellerContacts.name}</div>
                {data.sellerContacts.phone ? <div>{data.sellerContacts.phone}</div> : null}
                {data.sellerContacts.city ? <div>{data.sellerContacts.city}</div> : null}
                {data.sellerContacts.address ? <div>{data.sellerContacts.address}</div> : null}
              </div>
            ) : null}
          </section>

          <section className="space-y-2 rounded-card border border-line bg-paper p-5 text-sm">
            <h2 className="font-semibold">Покупатель</h2>
            <div>{data.buyerContacts?.name ?? '—'}</div>
            <div>{data.buyerContacts?.phone ?? '—'}</div>
          </section>

          <div className="flex flex-wrap gap-2">
            {data.status === 'PENDING_PAYMENT' ? (
              <Button variant="outline" size="sm" disabled={pending} onClick={() => void cancelOrder()}>
                Отменить заказ
              </Button>
            ) : null}
            {data.status === 'SHIPPED' ? (
              <Button size="sm" disabled={pending} onClick={() => void completeOrder()}>
                Получил заказ
              </Button>
            ) : null}
            {data.status === 'COMPLETED' ? (
              <Link to="/" className={buttonClass('outline', 'sm')}>
                В каталог
              </Link>
            ) : null}
          </div>
        </aside>
      </div>

      <section className="rounded-card border border-line bg-paper p-5">
        <h2 className="mb-3 font-semibold">История</h2>
        <ol className="space-y-2 text-sm">
          {data.history.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2">
              <span className="text-muted">
                {new Date(entry.createdAt).toLocaleString('ru-RU')}
              </span>
              <span>{ORDER_STATUS_LABEL[entry.toStatus]}</span>
              <span className="text-xs text-muted">{entry.actorType}</span>
              {entry.reason ? (
                <span className="text-xs text-muted">· {entry.reason}</span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Row({
  label,
  value,
  strong = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly strong?: boolean;
}) {
  return (
    <div className={`flex justify-between ${strong ? 'font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}