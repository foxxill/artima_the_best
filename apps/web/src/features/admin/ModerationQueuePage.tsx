import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { listModerationQueue } from '../../api/admin';
import type { ModerationRisk } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';

const RISK_LABEL: Readonly<Record<ModerationRisk, string>> = {
  HIGH: 'риск-категория',
  NEW_SHOP: 'новый бренд',
  LOW: 'обычный',
};

const RISK_TONE: Readonly<Record<ModerationRisk, 'signal' | 'outline'>> = {
  HIGH: 'signal',
  NEW_SHOP: 'outline',
  LOW: 'outline',
};

/** Очередь ручной модерации (этап 2.3, `ADM-06`): риск-категории и первые товары брендов. */
export function ModerationQueuePage() {
  const [state, setState] = useState<'' | 'PENDING' | 'IN_REVIEW'>('');
  const [risk, setRisk] = useState<'' | ModerationRisk>('');

  const queue = useQuery({
    queryKey: ['admin-moderation-queue', { state, risk }],
    queryFn: () =>
      listModerationQueue({
        ...(state ? { state } : {}),
        ...(risk ? { risk } : {}),
      }),
  });

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Очередь модерации
        </h2>
        <p className="mt-1 text-sm text-muted">
          Товары, которые ждут решения модератора: сначала риск-категории, затем первые
          товары новых брендов, внутри группы — от старых к новым.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Состояние
          <select
            value={state}
            onChange={(event) => setState(event.target.value as typeof state)}
            className="rounded-card border border-line px-3 py-2"
            aria-label="Состояние проверки"
          >
            <option value="">все</option>
            <option value="PENDING">Ждёт решения</option>
            <option value="IN_REVIEW">В работе</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          Риск
          <select
            value={risk}
            onChange={(event) => setRisk(event.target.value as typeof risk)}
            className="rounded-card border border-line px-3 py-2"
            aria-label="Риск листинга"
          >
            <option value="">любой</option>
            <option value="HIGH">Риск-категория</option>
            <option value="NEW_SHOP">Новый бренд</option>
            <option value="LOW">Обычный</option>
          </select>
        </label>
      </div>

      {queue.isPending ? (
        <PageLoading />
      ) : queue.error ? (
        <ErrorBox error={queue.error} />
      ) : queue.data.length === 0 ? (
        <EmptyState>Очередь пуста: товаров на ручной проверке нет.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-paper">
          {queue.data.map((item) => (
            <li key={item.product.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.product.title}</p>
                <p className="text-xs text-muted">
                  {item.shop.name} · {item.product.reviewState === 'IN_REVIEW' ? 'в работе' : 'ждёт решения'}
                  {item.product.submittedAt
                    ? ` · подан ${new Date(item.product.submittedAt).toLocaleDateString('ru-RU')}`
                    : ''}
                </p>
              </div>
              <Badge tone={RISK_TONE[item.risk]}>{RISK_LABEL[item.risk]}</Badge>
              <Link
                to={`/admin/moderation/products/${item.product.id}`}
                className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong"
              >
                Проверить
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
