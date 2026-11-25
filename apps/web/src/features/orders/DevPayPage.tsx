import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { formatMinor } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { useOrder, usePayOrder } from './queries';
import { OrderStatusBadge } from './OrderStatusBadge';

/** Dev-страница fake-провайдера: подтверждение или отклонение manual-платежа. */
export function DevPayPage() {
  const { id } = useParams();
  const order = useOrder(id);
  const pay = usePayOrder();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
  // Ключи разные для approve/decline: requestHash включает action, иначе смена
  // решения после ошибки даёт `IDEMPOTENCY_KEY_REUSED`.
  const [idempotencyKeys] = useState(() => ({
    approve: crypto.randomUUID(),
    decline: crypto.randomUUID(),
  }));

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

  async function submit(action: 'approve' | 'decline') {
    try {
      await pay.mutateAsync({ orderId: data.id, action, key: idempotencyKeys[action] });
      setError(null);
      void navigate(`/orders/${data.id}`);
    } catch (payError) {
      setError(payError);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <Link to={`/orders/${data.id}`} className="text-sm text-stone-500">
          ← К заказу
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Оплата заказа</h1>
        <p className="mt-1 text-sm text-stone-500">
          Это заглушка провайдера для разработки. Деньги не списываются.
        </p>
      </div>

      <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">{data.number}</span>
          <OrderStatusBadge status={data.status} />
        </div>
        <div className="text-sm text-stone-500">
          {data.sellerContacts?.name ?? data.shopId} ·{' '}
          {data.isPickupSnapshot ? 'самовывоз' : 'доставка'}
        </div>
        <div className="text-2xl font-semibold">{formatMinor(data.totalMinor)}</div>
      </section>

      {error ? <ErrorBox error={error} /> : null}

      {data.status === 'PENDING_PAYMENT' ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pay.isPending}
            onClick={() => void submit('approve')}
            className="rounded-md bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
          >
            {pay.isPending ? 'Обрабатываем…' : 'Оплатить'}
          </button>
          <button
            type="button"
            disabled={pay.isPending}
            onClick={() => void submit('decline')}
            className="rounded-md border border-stone-300 px-5 py-2.5 font-medium hover:bg-stone-100 disabled:opacity-50"
          >
            Отклонить
          </button>
        </div>
      ) : (
        <p className="text-sm text-stone-500">
          Заказ уже не ожидает оплаты. <Link to={`/orders/${data.id}`}>Открыть заказ</Link>.
        </p>
      )}
    </div>
  );
}