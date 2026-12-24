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
 * Демо-экран СБП. Это не отдельный платёжный провайдер: страница вызывает
 * тот же `POST /orders/:id/pay`, а в БД платёж остаётся `provider='fake'`.
 * Заказы одного checkout оплачиваются по очереди: `key={id}` перемонтирует
 * экран и пересоздаёт ключи идемпотентности для следующего заказа.
 */
export function SbpPayPage() {
  const { id } = useParams();
  return <SbpPayView key={id ?? ''} id={id ?? ''} />;
}

function SbpPayView({ id }: { readonly id: string }) {
  const order = useOrder(id);
  const orders = useOrders();
  const pay = usePayOrder();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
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
        void navigate(next ? `/pay/sbp/${next.id}` : `/orders/${data.id}`);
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
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Оплата через СБП</h1>
        {position && position.total > 1 ? (
          <p className="mt-1 text-sm text-muted">
            Заказ {position.index} из {position.total}
          </p>
        ) : null}
        <p className="mt-1 text-sm text-muted">
          Отсканируйте QR-код в приложении банка. Деньги не списываются — это демонстрационный
          режим.
        </p>
      </div>

      <div
        role="status"
        className="rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
      >
        Тестовый режим: платёж подтверждается кнопкой ниже. Провайдер в базе — <code>fake</code>.
      </div>

      <section className="space-y-4 rounded-card border border-line bg-paper p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">{data.number}</span>
          <OrderStatusBadge status={data.status} />
        </div>
        <div className="text-sm text-muted">
          {data.sellerContacts?.name ?? data.shopId} ·{' '}
          {data.isPickupSnapshot ? 'самовывоз' : 'доставка'}
        </div>

        <div className="flex flex-col items-center gap-3 py-4">
          <div
            aria-label="Демонстрационный QR-код СБП"
            className="grid h-44 w-44 grid-cols-5 gap-1 rounded-card border-8 border-white bg-paper p-2 shadow-sm ring-1 ring-line"
          >
            {Array.from({ length: 25 }, (_, index) => (
              <span
                key={index}
                className={
                  (index * 7 + data.number.length) % 3 === 0
                    ? 'rounded-sm bg-ink'
                    : 'rounded-sm bg-line/40'
                }
              />
            ))}
          </div>
          <div className="text-sm text-muted">Сумма к оплате</div>
          <div className="font-display text-3xl font-semibold tracking-tight">{formatMinor(data.totalMinor)}</div>
        </div>

        {error ? <ErrorBox error={error} /> : null}

        {data.status === 'PENDING_PAYMENT' ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pay.isPending}
              onClick={() => void submit('approve')}
              className="rounded-card bg-emerald-700 px-5 py-2.5 font-medium text-paper hover:bg-emerald-600 disabled:opacity-50"
            >
              {pay.isPending ? 'Подтверждаем…' : 'Я оплатил через СБП'}
            </button>
            <button
              type="button"
              disabled={pay.isPending}
              onClick={() => void submit('decline')}
              className="rounded-card border border-line px-5 py-2.5 font-medium hover:bg-line/30 disabled:opacity-50"
            >
              Отменить оплату
            </button>
          </div>
        ) : (
          <p className="text-sm text-muted">
            Заказ уже не ожидает оплаты. <Link to={`/orders/${data.id}`}>Открыть заказ</Link>.
          </p>
        )}
      </section>
    </div>
  );
}
