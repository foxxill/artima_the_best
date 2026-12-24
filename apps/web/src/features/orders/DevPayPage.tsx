import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { listOrders } from '../../api/orders';
import type { Order } from '../../api/orders-types';
import { formatMinor } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { checkoutPosition, findNextUnpaidOrder } from './nextUnpaid';
import { useOrder, useOrders, usePayOrder } from './queries';
import { OrderStatusBadge } from './OrderStatusBadge';

/**
 * Dev-страница fake-провайдера: подтверждение или отклонение manual-платежа.
 * Заказы одного checkout оплачиваются по очереди: `key={id}` перемонтирует
 * экран и пересоздаёт ключи идемпотентности для следующего заказа.
 */
export function DevPayPage() {
  const { id } = useParams();
  return <DevPayView key={id ?? ''} id={id ?? ''} />;
}

function DevPayView({ id }: { readonly id: string }) {
  const order = useOrder(id);
  const orders = useOrders();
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
  const position = orders.data ? checkoutPosition(orders.data, data) : null;

  async function submit(action: 'approve' | 'decline') {
    try {
      await pay.mutateAsync({ orderId: data.id, action, key: idempotencyKeys[action] });
      setError(null);
      if (action === 'approve') {
        let next: Order | null = null;
        try {
          next = findNextUnpaidOrder(await listOrders(), data);
        } catch {
          next = null;
        }
        void navigate(next ? `/dev/pay/${next.id}` : `/orders/${data.id}`);
        return;
      }
      void navigate(`/orders/${data.id}`);
    } catch (payError) {
      setError(payError);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <Link to={`/orders/${data.id}`} className="text-sm text-muted">
          ← К заказу
        </Link>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Оплата заказа</h1>
        {position && position.total > 1 ? (
          <p className="mt-1 text-sm text-muted">
            Заказ {position.index} из {position.total}
          </p>
        ) : null}
        <p className="mt-1 text-sm text-muted">
          Это заглушка провайдера для разработки. Деньги не списываются.
        </p>
      </div>

      <section className="space-y-2 rounded-card border border-line bg-paper p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">{data.number}</span>
          <OrderStatusBadge status={data.status} />
        </div>
        <div className="text-sm text-muted">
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
            className="rounded-card bg-emerald-700 px-5 py-2.5 font-medium text-paper hover:bg-emerald-600 disabled:opacity-50"
          >
            {pay.isPending ? 'Обрабатываем…' : 'Оплатить'}
          </button>
          <button
            type="button"
            disabled={pay.isPending}
            onClick={() => void submit('decline')}
            className="rounded-card border border-line px-5 py-2.5 font-medium hover:bg-line/30 disabled:opacity-50"
          >
            Отклонить
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted">
          Заказ уже не ожидает оплаты. <Link to={`/orders/${data.id}`}>Открыть заказ</Link>.
        </p>
      )}
    </div>
  );
}