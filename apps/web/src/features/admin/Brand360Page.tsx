import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { decideBrand, getBrand360, listApplicationReasons } from '../../api/admin';
import type { BrandModerationAction } from '../../api/types';
import { brandPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { APPLICATION_STAGE_LABEL, SHOP_STATUS_LABEL } from '../seller/labels';
import { BrandEventItem } from './BrandEventItem';
import { BrandNotesSection } from './BrandNotesSection';

const LIFECYCLE_ACTIONS: readonly {
  readonly action: BrandModerationAction;
  readonly label: string;
}[] = [
  { action: 'SUSPEND', label: 'Приостановить' },
  { action: 'REINSTATE', label: 'Восстановить' },
  { action: 'RECHECK', label: 'На повторную проверку' },
];

/** Brand 360 (этап 3.2, `ADM-05`): полный контекст бренда и действия жизненного цикла. */
export function Brand360Page() {
  const { id = '' } = useParams<{ id: string }>();
  const client = useQueryClient();
  const brand = useQuery({
    queryKey: ['admin-brand-360', id],
    queryFn: () => getBrand360(id),
    enabled: id !== '',
  });
  const reasons = useQuery({
    queryKey: ['admin-application-reasons'],
    queryFn: () => listApplicationReasons(),
  });

  const [action, setAction] = useState<BrandModerationAction>('SUSPEND');
  const [internalReason, setInternalReason] = useState('');
  const [publicMessage, setPublicMessage] = useState('');
  const [error, setError] = useState<unknown>(null);

  const mutation = useMutation({
    mutationFn: () =>
      decideBrand(id, {
        action,
        ...(internalReason.trim() ? { internalReason: internalReason.trim() } : {}),
        ...(publicMessage.trim() ? { publicMessage: publicMessage.trim() } : {}),
      }),
    onSuccess: async () => {
      setInternalReason('');
      setPublicMessage('');
      await client.invalidateQueries({ queryKey: ['admin-brand-360', id] });
    },
  });

  if (brand.isPending) {
    return <PageLoading />;
  }
  if (brand.error) {
    return <ErrorBox error={brand.error} />;
  }

  const { shop, owner, application, onboarding, products, orders, decisions, notes } = brand.data;
  const reasonList = reasons.data ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await mutation.mutateAsync();
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Link
          to="/admin/applications"
          className="text-sm text-muted underline underline-offset-4 hover:text-ink"
        >
          ← Заявки
        </Link>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          {shop.name}
        </h2>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium">
          {SHOP_STATUS_LABEL[shop.status]}
        </span>
        {application ? (
          <Link
            to={`/admin/applications/${application.id}`}
            className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong"
          >
            Открыть заявку
          </Link>
        ) : null}
      </div>

      <section className="rounded-card border border-line bg-paper p-5 text-sm">
        <h3 className="label-micro">Профиль</h3>
        <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <Row label="Адрес" value={brandPath(shop.slug)} />
          <Row label="Владелец" value={owner.email ?? owner.userId} />
          <Row label="Город" value={shop.city ?? '—'} />
          <Row label="Создан" value={new Date(shop.createdAt).toLocaleDateString('ru-RU')} />
          <Row label="Описание" value={shop.description ?? '—'} wide />
        </dl>
      </section>

      <section className="rounded-card border border-line bg-paper p-5 text-sm">
        <h3 className="label-micro">Заявка</h3>
        {application ? (
          <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <Row label="Стадия" value={APPLICATION_STAGE_LABEL[application.stage]} />
            <Row
              label="Подана"
              value={
                application.submittedAt
                  ? new Date(application.submittedAt).toLocaleString('ru-RU')
                  : '—'
              }
            />
            <Row
              label="Решение"
              value={
                application.decisionAt
                  ? new Date(application.decisionAt).toLocaleString('ru-RU')
                  : '—'
              }
            />
            <Row
              label="Повторная подача"
              value={
                application.reapplyAfter
                  ? new Date(application.reapplyAfter).toLocaleDateString('ru-RU')
                  : '—'
              }
            />
            <Row label="Сообщение бренду" value={application.reviewMessage ?? '—'} wide />
          </dl>
        ) : (
          <p className="mt-2 text-muted">Заявки нет.</p>
        )}
      </section>

      <section className="rounded-card border border-line bg-paper p-5 text-sm">
        <h3 className="label-micro">Онбординг</h3>
        {onboarding ? (
          <ol className="mt-3 space-y-1">
            {onboarding.steps.map((step, index) => (
              <li key={step.code} className="flex items-center gap-2">
                <span className="text-xs text-muted">{index + 1}.</span>
                <span className={step.status === 'DONE' ? 'line-through' : ''}>{step.title}</span>
                <span className="text-xs text-muted">
                  {step.status === 'DONE' ? 'выполнено' : 'ждёт'}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-muted">Чек-лист появится после одобрения заявки.</p>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-card border border-line bg-paper p-5 text-sm">
          <h3 className="label-micro">Товары</h3>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
            <Row label="Всего" value={String(products.total)} />
            <Row label="Опубликовано" value={String(products.published)} />
            <Row label="Черновики" value={String(products.draft)} />
            <Row label="В архиве" value={String(products.archived)} />
            <Row label="Скрыто модератором" value={String(products.hidden)} />
          </dl>
        </section>
        <section className="rounded-card border border-line bg-paper p-5 text-sm">
          <h3 className="label-micro">Заказы</h3>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
            <Row label="Всего" value={String(orders.total)} />
            <Row label="Оплачено" value={String(orders.paid)} />
            <Row label="GMV" value={formatMinor(orders.gmvMinor)} />
            <Row
              label="Последний"
              value={
                orders.lastOrderAt
                  ? new Date(orders.lastOrderAt).toLocaleDateString('ru-RU')
                  : '—'
              }
            />
          </dl>
        </section>
      </div>

      <section className="space-y-2">
        <h3 className="label-micro">История решений</h3>
        {decisions.length === 0 ? (
          <p className="text-sm text-muted">Решений ещё не было.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {decisions.map((event) => (
              <BrandEventItem key={event.id} event={event} reasons={reasonList} />
            ))}
          </ul>
        )}
      </section>

      <BrandNotesSection shopId={shop.id} notes={notes} />

      <form onSubmit={submit} className="space-y-3 rounded-card border border-line bg-paper p-5">
        <h3 className="label-micro">Жизненный цикл бренда</h3>
        <div className="grid gap-3 sm:grid-cols-[240px_1fr]">
          <label className="block text-sm">
            Действие
            <select
              value={action}
              onChange={(event) => setAction(event.target.value as BrandModerationAction)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            >
              {LIFECYCLE_ACTIONS.map((item) => (
                <option key={item.action} value={item.action}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Внутренняя причина
            <input
              value={internalReason}
              onChange={(event) => setInternalReason(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Видна только команде"
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            Сообщение бренду
            <textarea
              rows={2}
              value={publicMessage}
              onChange={(event) => setPublicMessage(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Обязательно для приостановки и повторной проверки"
            />
          </label>
        </div>
        {error ? <ErrorBox error={error} /> : null}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Сохраняем…' : 'Применить'}
        </Button>
      </form>
    </div>
  );
}

function Row({
  label,
  value,
  wide = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly wide?: boolean;
}) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="whitespace-pre-line">{value}</dd>
    </div>
  );
}

