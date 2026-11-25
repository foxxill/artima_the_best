import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { formatMinor } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { useCancelOrder, useCompleteOrder, useOrder } from './queries';
import { OrderStatusBadge } from './OrderStatusBadge';
import { ORDER_STATUS_LABEL } from './status';

export function OrderPage() {
  const { id } = useParams();
  const order = useOrder(id);
  const cancel = useCancelOrder();
  const complete = useCompleteOrder();
  const navigate = useNavigate();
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
          <Link to="/orders" className="text-sm text-stone-500">
            ← Мои заказы
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{data.number}</h1>
          <p className="mt-1 text-sm text-stone-500">
            {data.sellerContacts?.name ?? data.shopId} ·{' '}
            {new Date(data.createdAt).toLocaleString('ru-RU')}
          </p>
        </div>
        <OrderStatusBadge status={data.status} />
      </div>

      {error ? <ErrorBox error={error} /> : null}

      {data.status === 'PENDING_PAYMENT' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <span>Заказ ждёт оплаты. В fake-режиме оплату можно подтвердить на dev-странице.</span>
          <Link
            to={`/dev/pay/${data.id}`}
            className="rounded-md border border-amber-300 bg-white px-3 py-1.5 font-medium no-underline"
          >
            Перейти к оплате
          </Link>
        </div>
      ) : null}

      {data.status === 'CANCELLED' && data.cancelReason ? (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
          Причина отмены: {data.cancelReason}
        </div>
      ) : null}
<div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-semibold">Состав заказа</h2>
          <ul className="divide-y divide-stone-100">
            {data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-4 py-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-stone-100">
                  {item.coverUrlSnapshot ? (
                    <img
                      src={item.coverUrlSnapshot}
                      alt={item.titleSnapshot}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-40 flex-1">
                  <div className="font-medium">{item.titleSnapshot}</div>
                  <div className="text-sm text-stone-500">
                    {item.variantTitleSnapshot} × {item.qty}
                  </div>
                  {item.leadTimeDays > 0 ? (
                    <div className="text-xs text-stone-500">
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
          <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-5 text-sm">
            <h2 className="font-semibold">Оплата</h2>
            <Row label="Товары" value={formatMinor(data.itemsTotalMinor)} />
            <Row label="Доставка" value={formatMinor(data.shippingCostMinor)} />
            <div className="border-t border-stone-100 pt-2">
              <Row label="Итого" value={formatMinor(data.totalMinor)} strong />
            </div>
            <div className="pt-2 text-xs text-stone-500">
              Комиссия платформы: {formatMinor(data.platformFeeMinor)}
            </div>
          </section>

          <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-5 text-sm">
            <h2 className="font-semibold">
              {data.isPickupSnapshot ? 'Самовывоз' : 'Доставка'}
            </h2>
            <div>{data.shippingMethodName}</div>
            {data.shippingAddress?.line ? <div>{data.shippingAddress.line}</div> : null}
            {data.carrierName ? <div>Перевозчик: {data.carrierName}</div> : null}
            {data.trackingNumber ? <div>Трек: {data.trackingNumber}</div> : null}
            {data.sellerContacts ? (
              <div className="border-t border-stone-100 pt-2 text-stone-600">
                <div>{data.sellerContacts.name}</div>
                {data.sellerContacts.phone ? <div>{data.sellerContacts.phone}</div> : null}
                {data.sellerContacts.city ? <div>{data.sellerContacts.city}</div> : null}
                {data.sellerContacts.address ? <div>{data.sellerContacts.address}</div> : null}
              </div>
            ) : null}
          </section>

          <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-5 text-sm">
            <h2 className="font-semibold">Покупатель</h2>
            <div>{data.buyerContacts?.name ?? '—'}</div>
            <div>{data.buyerContacts?.phone ?? '—'}</div>
          </section>

          <div className="flex flex-wrap gap-2">
            {data.status === 'PENDING_PAYMENT' ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => void cancelOrder()}
                className="rounded-md border border-stone-300 px-4 py-2 text-sm hover:bg-stone-100 disabled:opacity-50"
              >
                Отменить заказ
              </button>
            ) : null}
            {data.status === 'SHIPPED' ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => void completeOrder()}
                className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
              >
                Получил заказ
              </button>
            ) : null}
            {data.status === 'COMPLETED' ? (
              <button
                type="button"
                onClick={() => void navigate('/')}
                className="rounded-md border border-stone-300 px-4 py-2 text-sm hover:bg-stone-100"
              >
                В каталог
              </button>
            ) : null}
          </div>
        </aside>
      </div>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-3 font-semibold">История</h2>
        <ol className="space-y-2 text-sm">
          {data.history.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2">
              <span className="text-stone-400">
                {new Date(entry.createdAt).toLocaleString('ru-RU')}
              </span>
              <span>{ORDER_STATUS_LABEL[entry.toStatus]}</span>
              <span className="text-xs text-stone-500">{entry.actorType}</span>
              {entry.reason ? (
                <span className="text-xs text-stone-500">· {entry.reason}</span>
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
      <span>{value}</span>
    </div>
  );
}