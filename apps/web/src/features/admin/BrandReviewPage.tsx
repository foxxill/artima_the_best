import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  assignApplication,
  decideApplication,
  getApplicationReview,
  listApplicationReasons,
} from '../../api/admin';
import type {
  ApplicationChecklistCriterion,
  ApplicationDecisionAction,
  ApplicationDecisionInput,
  ChecklistResult,
} from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { APPLICATION_STAGE_LABEL } from '../seller/labels';
import { ApplicationDetails } from './ApplicationDetails';
import { BrandEventItem } from './BrandEventItem';
import { BrandNotesSection } from './BrandNotesSection';
import { CHECKLIST_CRITERIA, DECISION_TEMPLATES, RISK_FLAG_LABEL } from './applicationTemplates';

const ACTIONS: readonly { readonly action: ApplicationDecisionAction; readonly label: string }[] = [
  { action: 'APPROVE', label: 'Одобрить' },
  { action: 'REQUEST_CHANGES', label: 'Нужны уточнения' },
  { action: 'REJECT', label: 'Отклонить' },
  { action: 'WAITLIST', label: 'В лист ожидания' },
];

type ChecklistDraft = Record<ApplicationChecklistCriterion, '' | ChecklistResult>;

const EMPTY_CHECKLIST: ChecklistDraft = {
  identity: '',
  authorship: '',
  imageRights: '',
  quality: '',
  assortment: '',
  categories: '',
  fulfillment: '',
  visualQuality: '',
};

/** Рассмотрение заявки (этап 3.2, `ADM-03`): чек-лист, причина из словаря и решение. */
export function BrandReviewPage() {
  const { id = '' } = useParams<{ id: string }>();
  const client = useQueryClient();
  const review = useQuery({
    queryKey: ['admin-application-review', id],
    queryFn: () => getApplicationReview(id),
    enabled: id !== '',
  });
  const reasons = useQuery({
    queryKey: ['admin-application-reasons'],
    queryFn: () => listApplicationReasons(),
  });

  const [action, setAction] = useState<ApplicationDecisionAction>('APPROVE');
  const [checklist, setChecklist] = useState<ChecklistDraft>(EMPTY_CHECKLIST);
  const [reasonCode, setReasonCode] = useState('');
  const [internalReason, setInternalReason] = useState('');
  const [publicMessage, setPublicMessage] = useState('');
  const [reapplyAfterDays, setReapplyAfterDays] = useState('');
  const [error, setError] = useState<unknown>(null);

  const assign = useMutation({
    mutationFn: () => assignApplication(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin-application-review', id] }),
  });

  const mutation = useMutation({
    mutationFn: (input: ApplicationDecisionInput) => decideApplication(id, input),
    onSuccess: async () => {
      setChecklist(EMPTY_CHECKLIST);
      setReasonCode('');
      setInternalReason('');
      setPublicMessage('');
      setReapplyAfterDays('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-application-review', id] }),
        client.invalidateQueries({ queryKey: ['admin-application-queue'] }),
      ]);
    },
  });

  if (review.isPending) {
    return <PageLoading />;
  }
  if (review.error) {
    return <ErrorBox error={review.error} />;
  }

  const { application, shop, owner, curator, riskFlags, categories, events, notes } = review.data;
  const reasonList = reasons.data ?? [];
  const actionReasons = reasonList.filter(
    (reason) => reason.action === null || reason.action === action,
  );
  const templates = DECISION_TEMPLATES[action];
  const canTake = application.stage === 'SUBMITTED' || application.stage === 'IN_REVIEW';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const filled = Object.fromEntries(
      Object.entries(checklist).filter(([, value]) => value !== ''),
    ) as Partial<Record<ApplicationChecklistCriterion, ChecklistResult>>;
    try {
      await mutation.mutateAsync({
        action,
        ...(reasonCode ? { reasonCode } : {}),
        ...(internalReason.trim() ? { internalReason: internalReason.trim() } : {}),
        ...(publicMessage.trim() ? { publicMessage: publicMessage.trim() } : {}),
        ...(action === 'REJECT' && reapplyAfterDays.trim()
          ? { reapplyAfterDays: Number(reapplyAfterDays) }
          : {}),
        checklist: filled,
      });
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
          ← Все заявки
        </Link>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          {application.brandName ?? shop.name}
        </h2>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium">
          {APPLICATION_STAGE_LABEL[application.stage]}
        </span>
        {riskFlags.map((flag) => (
          <Badge key={flag} tone={flag === 'RISK_CATEGORY' ? 'signal' : 'outline'}>
            {RISK_FLAG_LABEL[flag]}
          </Badge>
        ))}
        <Link
          to={`/admin/brands/${shop.id}`}
          className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong"
        >
          Бренд 360
        </Link>
      </div>

      <p className="text-sm text-muted">
        Владелец: {owner.email ?? 'email скрыт'} · Куратор:{' '}
        {curator ? (curator.email ?? curator.userId) : 'не назначен'}
        {categories.length > 0
          ? ` · Категории: ${categories.map((category) => category.name).join(', ')}`
          : ''}
      </p>

      {canTake ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={assign.isPending}
            onClick={() => assign.mutate()}
          >
            {assign.isPending ? 'Назначаем…' : 'Взять в работу'}
          </Button>
          {assign.error ? <ErrorBox error={assign.error} /> : null}
        </div>
      ) : null}

      <section className="rounded-card border border-line bg-paper p-5 text-sm">
        <h3 className="label-micro">Заявка</h3>
        <ApplicationDetails application={application} returnPolicy={shop.returnPolicy} />
      </section>

      <section className="space-y-2">
        <h3 className="label-micro">Переписка</h3>
        {application.messages.length === 0 ? (
          <p className="text-sm text-muted">Сообщений пока нет.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {application.messages.map((message) => (
              <li
                key={message.id}
                className="rounded-card border border-line bg-white/60 px-4 py-2"
              >
                <p className="text-xs text-muted">
                  {message.authorRole === 'APPLICANT'
                    ? 'Заявитель'
                    : message.authorRole === 'CURATOR'
                      ? 'Куратор'
                      : 'Система'}{' '}
                  · {new Date(message.createdAt).toLocaleString('ru-RU')}
                </p>
                <p className="whitespace-pre-line">{message.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>


      <form onSubmit={submit} className="space-y-4 rounded-card border border-line bg-paper p-5">
        <h3 className="label-micro">Решение куратора</h3>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Чек-лист критериев</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CHECKLIST_CRITERIA.map((criterion) => (
              <label key={criterion.code} className="block text-sm">
                {criterion.label}
                <select
                  value={checklist[criterion.code]}
                  onChange={(event) =>
                    setChecklist((current) => ({
                      ...current,
                      [criterion.code]: event.target.value as '' | ChecklistResult,
                    }))
                  }
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                  aria-label={`Критерий: ${criterion.label}`}
                >
                  <option value="">не отмечено</option>
                  <option value="PASS">Соответствует</option>
                  <option value="FAIL">Не соответствует</option>
                </select>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-[240px_1fr]">
          <label className="block text-sm">
            Действие
            <select
              value={action}
              onChange={(event) => {
                setAction(event.target.value as ApplicationDecisionAction);
                setReasonCode('');
              }}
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
            Причина (словарь)
            <select
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              aria-label="Причина решения"
            >
              <option value="">выберите причину</option>
              {actionReasons.map((reason) => (
                <option key={reason.code} value={reason.code}>
                  {reason.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm sm:col-span-2">
            Комментарий staff (необязательно)
            <input
              value={internalReason}
              onChange={(event) => setInternalReason(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Виден только команде"
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            Шаблон сообщения бренду
            <select
              value=""
              onChange={(event) => {
                const template = templates.find((item) => item.code === event.target.value);
                if (template) {
                  setPublicMessage(template.text);
                }
              }}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              aria-label="Шаблон сообщения"
            >
              <option value="">выберите шаблон</option>
              {templates.map((template) => (
                <option key={template.code} value={template.code}>
                  {template.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm sm:col-span-2">
            Сообщение бренду
            <textarea
              rows={3}
              value={publicMessage}
              onChange={(event) => setPublicMessage(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Обязательно для уточнений, отказа и листа ожидания"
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
              <BrandEventItem key={event.id} event={event} reasons={reasonList} />
            ))}
          </ul>
        )}
      </section>

      <BrandNotesSection shopId={shop.id} notes={notes} />
    </div>
  );
}

