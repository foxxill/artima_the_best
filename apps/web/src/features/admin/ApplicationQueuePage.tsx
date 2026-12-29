import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { assignApplication, listApplicationQueue } from '../../api/admin';
import type { ApplicationRisk, ApplicationStage } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { APPLICATION_STAGE_LABEL } from '../seller/labels';
import { RISK_FLAG_LABEL } from './applicationTemplates';

const STAGES: readonly ApplicationStage[] = [
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'WAITLISTED',
  'WITHDRAWN',
  'DRAFT',
];

/** Возраст заявки в днях: сколько она ждёт решения куратора. */
function ageDays(submittedAt: string | null): number | null {
  if (!submittedAt) {
    return null;
  }
  return Math.max(0, Math.floor((Date.now() - new Date(submittedAt).getTime()) / 86_400_000));
}

/** Очередь заявок брендов (этап 3.2, `ADM-02`): фильтры, риск-флаги и взятие в работу. */
export function ApplicationQueuePage() {
  const client = useQueryClient();
  const [stage, setStage] = useState<'' | ApplicationStage>('');
  const [risk, setRisk] = useState<'' | ApplicationRisk>('');
  const [curator, setCurator] = useState<'' | 'me' | 'none'>('');

  const queue = useQuery({
    queryKey: ['admin-application-queue', { stage, risk, curator }],
    queryFn: () =>
      listApplicationQueue({
        ...(stage ? { stage } : {}),
        ...(risk ? { risk } : {}),
        ...(curator ? { curator } : {}),
      }),
  });

  const assign = useMutation({
    mutationFn: (id: string) => assignApplication(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin-application-queue'] }),
  });

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Заявки брендов
        </h2>
        <p className="mt-1 text-sm text-muted">
          Очередь куратора: давно ожидающие — первыми. Риск — риск-категория или повторная подача
          после отказа.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Этап
          <select
            value={stage}
            onChange={(event) => setStage(event.target.value as typeof stage)}
            className="rounded-card border border-line px-3 py-2"
            aria-label="Этап заявки"
          >
            <option value="">ждут решения</option>
            {STAGES.map((value) => (
              <option key={value} value={value}>
                {APPLICATION_STAGE_LABEL[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Риск
          <select
            value={risk}
            onChange={(event) => setRisk(event.target.value as typeof risk)}
            className="rounded-card border border-line px-3 py-2"
            aria-label="Риск заявки"
          >
            <option value="">любой</option>
            <option value="HIGH">Высокий</option>
            <option value="LOW">Обычный</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          Куратор
          <select
            value={curator}
            onChange={(event) => setCurator(event.target.value as typeof curator)}
            className="rounded-card border border-line px-3 py-2"
            aria-label="Куратор заявки"
          >
            <option value="">любой</option>
            <option value="me">мои</option>
            <option value="none">не назначен</option>
          </select>
        </label>
      </div>

      {queue.isPending ? (
        <PageLoading />
      ) : queue.error ? (
        <ErrorBox error={queue.error} />
      ) : queue.data.length === 0 ? (
        <EmptyState>Заявок в очереди нет.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-paper">
          {queue.data.map((item) => {
            const days = ageDays(item.application.submittedAt);
            const canTake =
              item.application.stage === 'SUBMITTED' || item.application.stage === 'IN_REVIEW';
            return (
              <li
                key={item.application.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {item.application.brandName ?? item.shop.name}
                  </p>
                  <p className="text-xs text-muted">
                    {APPLICATION_STAGE_LABEL[item.application.stage]} ·{' '}
                    {item.owner.email ?? 'email скрыт'}
                    {days !== null ? ` · ждёт ${days} дн.` : ''}
                    {item.categories.length > 0
                      ? ` · ${item.categories.map((category) => category.name).join(', ')}`
                      : ''}
                    {item.curator
                      ? ` · куратор ${item.curator.email ?? item.curator.userId}`
                      : ' · куратор не назначен'}
                  </p>
                </div>
                {item.riskFlags.map((flag) => (
                  <Badge key={flag} tone={flag === 'RISK_CATEGORY' ? 'signal' : 'outline'}>
                    {RISK_FLAG_LABEL[flag]}
                  </Badge>
                ))}
                {canTake ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={assign.isPending}
                    onClick={() => assign.mutate(item.application.id)}
                  >
                    Взять в работу
                  </Button>
                ) : null}
                <Link
                  to={`/admin/applications/${item.application.id}`}
                  className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong"
                >
                  Проверить
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {assign.error ? <ErrorBox error={assign.error} /> : null}
    </section>
  );
}

