import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listBrandQueue } from '../../api/admin';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { APPLICATION_STAGE_LABEL, SHOP_STATUS_LABEL } from '../seller/labels';

/** Очередь брендов, ожидающих решения модератора. */
export function BrandQueuePage() {
  const queue = useQuery({ queryKey: ['admin-brand-queue'], queryFn: () => listBrandQueue() });

  if (queue.isPending) {
    return <PageLoading />;
  }
  if (queue.error) {
    return <ErrorBox error={queue.error} />;
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Заявки брендов
        </h2>
        <p className="mt-1 text-sm text-muted">
          Бренды, ожидающие решения модератора. После одобрения витрина и публикация товаров
          открываются сразу.
        </p>
      </div>

      {queue.data.length === 0 ? (
        <EmptyState>Заявок на проверке нет.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-paper">
          {queue.data.map((item) => (
            <li
              key={item.shop.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {item.application?.brandName ?? item.shop.name}
                </p>
                <p className="text-xs text-muted">
                  {item.shop.name} · {item.owner.email ?? 'email скрыт'} ·{' '}
                  {item.application
                    ? APPLICATION_STAGE_LABEL[item.application.stage]
                    : SHOP_STATUS_LABEL[item.shop.status]}
                </p>
              </div>
              <Link
                to={`/admin/brands/${item.shop.id}`}
                className="text-sm font-bold underline underline-offset-4 hover:text-signal"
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
