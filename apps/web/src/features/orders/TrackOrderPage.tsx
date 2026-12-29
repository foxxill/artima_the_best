import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { getTrackedOrders, guestOrderAction, requestTrackLink } from '../../api/orders';
import type { GuestOrderAction, TrackedOrder } from '../../api/orders-types';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { OrderStatusBadge } from './OrderStatusBadge';
import { ORDER_STATUS_LABEL } from './status';

const trackKey = (token: string) => ['track-order', token] as const;

/**
 * Гостевое отслеживание заказа (`PUB-28`, `ORD-05`, этап 6.5): без входа —
 * email и номер заказа, дальше доступ по magic-link из письма.
 */
export function TrackOrderPage() {
  const { token } = useParams();
  return token ? <TrackedOrdersView token={token} /> : <TrackRequestForm />;
}

function TrackRequestForm() {
  const [email, setEmail] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [error, setError] = useState<unknown>(null);
  const request = useMutation({
    mutationFn: (input: { readonly email: string; readonly orderNumber: string }) =>
      requestTrackLink(input.email, input.orderNumber),
  });

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await request.mutateAsync({ email: email.trim(), orderNumber: orderNumber.trim() });
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <p className="label-micro">Заказ</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Отследить заказ
        </h1>
        <p className="mt-1 text-sm text-muted">
          Укажите email и номер заказа — пришлём ссылку на статус, трекинг и действия. Аккаунт не
          нужен.
        </p>
      </div>

      {request.isSuccess ? (
        <div
          role="status"
          className="rounded-card border border-status-success-border bg-status-success-bg px-4 py-3 text-sm text-status-success-text"
        >
          Письмо отправлено на {email}. Ссылка действует до{' '}
          {new Date(request.data.expiresAt).toLocaleDateString('ru-RU')}.
        </div>
      ) : null}
      {error ? <ErrorBox error={error} /> : null}

      <form onSubmit={submit} className="space-y-4" noValidate>
        <label className="block text-sm" htmlFor="track-email">
          Email
          <input
            id="track-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="you@example.com"
          />
        </label>
        <label className="block text-sm" htmlFor="track-number">
          Номер заказа
          <input
            id="track-number"
            autoComplete="off"
            required
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="ART-2026-000001"
          />
        </label>
        <Button type="submit" disabled={request.isPending}>
          {request.isPending ? 'Отправляем…' : 'Прислать ссылку'}
        </Button>
      </form>
    </div>
  );
}

function TrackedOrdersView({ token }: { readonly token: string }) {
  const client = useQueryClient();
  const tracked = useQuery({
    queryKey: trackKey(token),
    queryFn: () => getTrackedOrders(token),
    retry: false,
  });
  const action = useMutation({
    mutationFn: (input: {
      readonly orderId: string;
      readonly action: GuestOrderAction;
      readonly reason?: string;
    }) =>
      guestOrderAction(input.orderId, {
        token,
        action: input.action,
        ...(input.reason ? { reason: input.reason } : {}),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: trackKey(token) });
    },
  });
  const [error, setError] = useState<unknown>(null);

  if (tracked.isPending) {
    return <PageLoading />;
  }
  if (tracked.error) {
    return <ErrorBox error={tracked.error} />;
  }
  if (!tracked.data || tracked.data.orders.length === 0) {
    return <EmptyState>По этой ссылке заказов нет.</EmptyState>;
  }

  async function run(orderId: string, kind: GuestOrderAction, reason?: string) {
    setError(null);
    try {
      await action.mutateAsync({ orderId, action: kind, ...(reason ? { reason } : {}) });
    } catch (actionError) {
      setError(actionError);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="label-micro">Заказ</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Отслеживание заказа
        </h1>
        <p className="mt-1 text-sm text-muted">
          Ссылка для {tracked.data.email} действует до{' '}
          {new Date(tracked.data.expiresAt).toLocaleDateString('ru-RU')}.
        </p>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      {tracked.data.orders.map((order) => (
        <TrackedOrderCard
          key={order.id}
          order={order}
          pending={action.isPending}
          onAction={(kind, reason) => void run(order.id, kind, reason)}
        />
      ))}

      <p className="text-sm text-muted">
        <Link to="/register">Создать аккаунт</Link> с этим email — заказы перейдут в кабинет.
      </p>
    </div>
  );
}

interface TrackedOrderCardProps {
  readonly order: TrackedOrder;
  readonly pending: boolean;
  readonly onAction: (kind: GuestOrderAction, reason?: string) => void;
}

function TrackedOrderCard({ order, pending, onAction }: TrackedOrderCardProps) {
  const [problem, setProblem] = useState('');
  return (
    <section className="space-y-4 rounded-card border border-line bg-paper p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold tabular-nums">{order.number}</h2>
          <p className="text-sm text-muted">
            {order.shopName ?? order.shopId} ·{' '}
            {new Date(order.createdAt).toLocaleDateString('ru-RU')}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </header>

      <ul className="divide-y divide-line text-sm">
        {order.items.map((item, index) => (
          <li key={`${order.id}-${index}`} className="flex justify-between gap-4 py-2">
            <span>
              {item.title} · {item.variantTitle} × {item.qty}
            </span>
            <span className="tabular-nums">{formatMinor(item.lineTotalMinor)}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-muted">
          {order.isPickup ? 'Самовывоз' : order.shippingMethodName}
          {order.trackingNumber ? ` · трек ${order.trackingNumber}` : ''}
        </span>
        <span className="font-semibold tabular-nums">{formatMinor(order.totalMinor)}</span>
      </div>

      <ol className="space-y-1 text-sm">
        {order.timeline.map((entry, index) => (
          <li key={`${order.id}-step-${index}`} className="flex flex-wrap gap-2">
            <span className="text-muted">{new Date(entry.at).toLocaleString('ru-RU')}</span>
            <span>{ORDER_STATUS_LABEL[entry.status]}</span>
            {entry.reason ? <span className="text-xs text-muted">· {entry.reason}</span> : null}
          </li>
        ))}
      </ol>

      {order.actions.canCancel || order.actions.canReportProblem ? (
        <div className="space-y-3 border-t border-line pt-3">
          {order.actions.canCancel ? (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => onAction('cancel', 'Отменено покупателем')}
            >
              Отменить заказ
            </Button>
          ) : null}
          {order.actions.canReportProblem ? (
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-48 flex-1 text-sm" htmlFor={`problem-${order.id}`}>
                Проблема с заказом
                <input
                  id={`problem-${order.id}`}
                  value={problem}
                  onChange={(event) => setProblem(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                  placeholder="Опишите, что случилось"
                />
              </label>
              <Button
                variant="outline"
                size="sm"
                disabled={pending || problem.trim().length === 0}
                onClick={() => onAction('problem', problem.trim())}
              >
                Сообщить о проблеме
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
