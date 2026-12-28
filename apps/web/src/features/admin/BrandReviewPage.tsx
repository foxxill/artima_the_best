import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { decideBrand, getBrandReview, listAdminProducts } from '../../api/admin';
import type {
  BrandApplication,
  BrandDecisionInput,
  BrandModerationAction,
  ShopModerationEvent,
} from '../../api/types';
import { formatMinor } from '../../lib/money';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { APPLICATION_STAGE_LABEL, SHOP_STATUS_LABEL } from '../seller/labels';
import { ProductModerationItem } from './ProductModerationItem';

const ACTIONS: readonly { readonly action: BrandModerationAction; readonly label: string }[] = [
  { action: 'APPROVE', label: 'Одобрить' },
  { action: 'REQUEST_CHANGES', label: 'Нужны уточнения' },
  { action: 'REJECT', label: 'Отклонить' },
  { action: 'WAITLIST', label: 'В лист ожидания' },
  { action: 'SUSPEND', label: 'Приостановить' },
  { action: 'REINSTATE', label: 'Восстановить' },
  { action: 'RECHECK', label: 'Вернуть на проверку' },
];

/** Карточка бренда: заявка, товары, решение модератора и история. */
export function BrandReviewPage() {
  const { id = '' } = useParams<{ id: string }>();
  const client = useQueryClient();
  const review = useQuery({
    queryKey: ['admin-brand-review', id],
    queryFn: () => getBrandReview(id),
    enabled: id !== '',
  });
  const products = useQuery({
    queryKey: ['admin-brand-products', id],
    queryFn: () => listAdminProducts({ shopId: id }),
    enabled: id !== '',
  });
  const [action, setAction] = useState<BrandModerationAction>('APPROVE');
  const [internalReason, setInternalReason] = useState('');
  const [publicMessage, setPublicMessage] = useState('');
  const [reapplyAfterDays, setReapplyAfterDays] = useState('');
  const [error, setError] = useState<unknown>(null);

  const mutation = useMutation({
    mutationFn: (input: BrandDecisionInput) => decideBrand(id, input),
    onSuccess: async () => {
      setInternalReason('');
      setPublicMessage('');
      setReapplyAfterDays('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-brand-review', id] }),
        client.invalidateQueries({ queryKey: ['admin-brand-queue'] }),
      ]);
    },
  });

  if (review.isPending) {
    return <PageLoading />;
  }
  if (review.error) {
    return <ErrorBox error={review.error} />;
  }

  const { shop, application, events } = review.data;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await mutation.mutateAsync({
        action,
        ...(internalReason.trim() ? { internalReason: internalReason.trim() } : {}),
        ...(publicMessage.trim() ? { publicMessage: publicMessage.trim() } : {}),
        ...(action === 'REJECT' && reapplyAfterDays.trim()
          ? { reapplyAfterDays: Number(reapplyAfterDays) }
          : {}),
      });
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Link
          to="/admin/brands"
          className="text-sm text-muted underline underline-offset-4 hover:text-ink"
        >
          ← Все заявки
        </Link>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          {shop.name}
        </h2>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium">
          {SHOP_STATUS_LABEL[shop.status]}
        </span>
      </div>

      <section className="rounded-card border border-line bg-paper p-5 text-sm">
        <h3 className="label-micro">Заявка</h3>
        {application ? (
          <ApplicationDetails application={application} returnPolicy={shop.returnPolicy} />
        ) : (
          <p className="mt-2 text-muted">Заявки нет — бренд создан до введения проверки.</p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="label-micro">Товары бренда</h3>
        {products.isPending ? (
          <p className="text-sm text-muted">Загружаем товары…</p>
        ) : products.error ? (
          <ErrorBox error={products.error} />
        ) : products.data.length === 0 ? (
          <p className="text-sm text-muted">У бренда пока нет товаров.</p>
        ) : (
          <ul className="space-y-2">
            {products.data.map((item) => (
              <ProductModerationItem key={item.product.id} product={item.product} />
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={submit} className="space-y-3 rounded-card border border-line bg-paper p-5">
        <h3 className="label-micro">Решение модератора</h3>
        <div className="grid gap-3 sm:grid-cols-[240px_1fr]">
          <label className="block text-sm">
            Действие
            <select
              value={action}
              onChange={(event) => setAction(event.target.value as BrandModerationAction)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            >
              {ACTIONS.map((item) => (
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
              placeholder="Видна только команде; нужна для любого решения, кроме одобрения"
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            Сообщение бренду
            <textarea
              rows={3}
              value={publicMessage}
              onChange={(event) => setPublicMessage(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Обязательно для уточнений, отказа, листа ожидания, приостановки и повторной проверки"
            />
          </label>
          {action === 'REJECT' ? (
            <label className="block text-sm sm:col-span-2">
              Срок повторной подачи, дней (по умолчанию 90)
              <input
                type="number"
                min={1}
                max={365}
                value={reapplyAfterDays}
                onChange={(event) => setReapplyAfterDays(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
              />
            </label>
          ) : null}
        </div>
        {error ? <ErrorBox error={error} /> : null}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Сохраняем…' : 'Применить решение'}
        </Button>
      </form>

      <section className="space-y-2">
        <h3 className="label-micro">История решений</h3>
        {events.length === 0 ? (
          <p className="text-sm text-muted">Решений ещё не было.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {events.map((event) => (
              <EventItem key={event.id} event={event} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Блоки заявки v2 (этап 3.1): снимок поданной заявки, иначе черновик. */
function ApplicationDetails({
  application,
  returnPolicy,
}: {
  readonly application: BrandApplication;
  readonly returnPolicy: string | null;
}) {
  const payload = application.submittedPayload ?? application.draftPayload ?? {};
  const contact = payload.contact ?? {};
  const brand = payload.brand ?? {};
  const legal = payload.legal ?? {};
  const production = payload.production ?? {};
  const logistics = payload.logistics ?? {};
  const works = payload.portfolio?.works ?? [];
  const priceRange =
    application.priceFromMinor !== null && application.priceToMinor !== null
      ? `${formatMinor(application.priceFromMinor)} — ${formatMinor(application.priceToMinor)}`
      : '—';

  return (
    <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
      <Row label="Стадия" value={APPLICATION_STAGE_LABEL[application.stage]} />
      <Row
        label="Контакт"
        value={
          [contact.name, contact.role, contact.email, contact.phone].filter(Boolean).join(', ') ||
          '—'
        }
      />
      <Row
        label="Бренд"
        value={[brand.name, brand.country, brand.year].filter(Boolean).join(', ') || '—'}
      />
      <Row
        label="Юрданные"
        value={
          [legal.entityType, legal.registrationData, legal.country].filter(Boolean).join(', ') ||
          '—'
        }
      />
      <Row label="Категории" value={application.categoryIds.join(', ') || '—'} />
      <Row label="Цены" value={priceRange} />
      <Row
        label="Производство"
        value={
          [
            production.where,
            production.kind,
            production.capacityPerMonth ? `${production.capacityPerMonth} в месяц` : null,
          ]
            .filter(Boolean)
            .join(' · ') || '—'
        }
        wide
      />
      <Row
        label="Логистика"
        value={
          [
            logistics.shipFromCity,
            (logistics.deliveryZones ?? []).join(', '),
            (logistics.carriers ?? []).join(', '),
          ]
            .filter(Boolean)
            .join(' · ') || '—'
        }
        wide
      />
      <Row
        label="Портфолио"
        value={
          works.length > 0
            ? works
                .map(
                  (work, index) =>
                    `${index + 1}. ${work.title ?? '—'} (${work.materials ?? '—'}, ${
                      work.technique ?? '—'
                    })`,
                )
                .join('\n')
            : '—'
        }
        wide
      />
      <Row label="Условия возврата" value={returnPolicy ?? '—'} wide />
    </dl>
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

function EventItem({ event }: { readonly event: ShopModerationEvent }) {
  return (
    <li className="rounded-card border border-line bg-white/60 px-4 py-2">
      <p className="font-medium">
        {SHOP_STATUS_LABEL[event.fromStatus]} → {SHOP_STATUS_LABEL[event.toStatus]} ·{' '}
        {event.action}
      </p>
      <p className="text-xs text-muted">{new Date(event.createdAt).toLocaleString('ru-RU')}</p>
      {event.internalReason ? <p>Причина: {event.internalReason}</p> : null}
      {event.publicMessage ? <p>Бренду: {event.publicMessage}</p> : null}
    </li>
  );
}
