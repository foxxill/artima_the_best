import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  decideModeration,
  getAdminProduct,
  listModerationReasons,
  type ModerationDecisionKind,
} from '../../api/admin';
import type {
  ModerationFieldReasons,
  ModerationReason,
  ProductModerationAction,
} from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';

const ACTION_LABEL: Readonly<Record<ProductModerationAction, string>> = {
  HIDE: 'скрыт модератором',
  RESTORE: 'возвращён на витрину',
  TAKE: 'взят в работу',
  APPROVE: 'одобрен',
  REQUEST_CHANGES: 'возвращён на исправление',
  ESCALATE: 'эскалирован в T&S',
};

const STATE_LABEL: Readonly<Record<string, string>> = {
  NONE: 'не проверялся',
  AUTO_REVIEW: 'прошёл проверку',
  PENDING: 'ждёт решения',
  IN_REVIEW: 'в работе',
  CHANGES_REQUESTED: 'требует исправлений',
};

const DECISIONS: readonly { readonly kind: ModerationDecisionKind; readonly label: string }[] = [
  { kind: 'take', label: 'Взять в работу' },
  { kind: 'approve', label: 'Одобрить' },
  { kind: 'request-changes', label: 'Вернуть на исправление' },
  { kind: 'hide', label: 'Скрыть' },
  { kind: 'escalate', label: 'Эскалировать' },
];

/** Карточка товара в очереди модерации (этап 2.3, `ADM-07`): фото, замечания и причины. */
export function ModerationProductPage() {
  const { id = '' } = useParams();
  const client = useQueryClient();
  const [decisionCode, setDecisionCode] = useState('');
  const [fieldCodes, setFieldCodes] = useState<Record<string, string[]>>({});
  const [publicMessage, setPublicMessage] = useState('');
  const [internalReason, setInternalReason] = useState('');
  const [error, setError] = useState<unknown>(null);

  const review = useQuery({
    queryKey: ['admin-moderation-product', id],
    queryFn: () => getAdminProduct(id),
    enabled: id.length > 0,
  });
  const reasons = useQuery({
    queryKey: ['admin-moderation-reasons'],
    queryFn: () => listModerationReasons(),
  });

  const mutation = useMutation({
    mutationFn: (kind: ModerationDecisionKind) => {
      const fieldReasons = fieldReasonsOf(fieldCodes);
      return decideModeration(id, kind, {
        ...(decisionCode ? { decisionCode } : {}),
        ...(fieldReasons ? { fieldReasons } : {}),
        ...(internalReason.trim() ? { internalReason: internalReason.trim() } : {}),
        ...(publicMessage.trim() ? { publicMessage: publicMessage.trim() } : {}),
      });
    },
    onSuccess: async () => {
      setError(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-moderation-product', id] }),
        client.invalidateQueries({ queryKey: ['admin-moderation-queue'] }),
        client.invalidateQueries({ queryKey: ['admin-products'] }),
      ]);
    },
    onError: (mutationError: unknown) => setError(mutationError),
  });

  if (review.isPending || reasons.isPending) {
    return <PageLoading />;
  }
  if (review.error) {
    return <ErrorBox error={review.error} />;
  }

  const { product, shop, events } = review.data;
  const dictionary = reasons.data ?? [];
  const fieldGroups = groupByField(dictionary);

  function toggleFieldCode(field: string, code: string): void {
    setFieldCodes((current) => {
      const list = current[field] ?? [];
      const next = list.includes(code) ? list.filter((item) => item !== code) : [...list, code];
      return { ...current, [field]: next };
    });
  }

  return (
    <section className="space-y-4">
      <Link to="/admin/moderation/products" className="text-sm underline underline-offset-4">
        ← К очереди
      </Link>

      <div className="rounded-card border border-line bg-paper p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-extrabold uppercase tracking-[-0.02em]">
            {product.title}
          </h2>
          <Badge tone="outline">
            {STATE_LABEL[product.reviewState ?? 'NONE'] ?? product.reviewState}
          </Badge>
          {typeof product.qualityScore === 'number' ? (
            <Badge tone="outline">оценка {product.qualityScore}</Badge>
          ) : null}
          {product.moderationHiddenAt ? <Badge tone="signal">скрыт модератором</Badge> : null}
        </div>
        <p className="mt-1 text-sm text-muted">
          <Link to={`/admin/brands/${shop.id}`} className="underline underline-offset-4">
            {shop.name}
          </Link>{' '}
          · {product.slug}
        </p>
        <p className="mt-2 text-sm">{product.description}</p>
        {product.imageUrls.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {product.imageUrls.map((url) => (
              <li key={url}>
                <img src={url} alt={product.title} className="h-24 w-24 rounded-card object-cover" />
              </li>
            ))}
          </ul>
        ) : null}
        {product.qualityIssues && product.qualityIssues.length > 0 ? (
          <ul className="mt-3 space-y-1 text-sm">
            {product.qualityIssues.map((issue) => (
              <li key={`${issue.code}-${issue.field}-${issue.message}`}>
                <span className="font-medium">{issue.field}:</span> {issue.message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="space-y-3 rounded-card border border-line bg-paper p-4">
        <h3 className="font-medium">Решение модератора</h3>

        <label className="block text-sm">
          Причина решения (словарь)
          <select
            value={decisionCode}
            onChange={(event) => setDecisionCode(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            aria-label="Причина решения"
          >
            <option value="">не выбрана</option>
            {dictionary.map((reason) => (
              <option key={reason.code} value={reason.code}>
                {reason.label}
              </option>
            ))}
          </select>
        </label>

        {Object.entries(fieldGroups).map(([field, fieldReasons]) => (
          <fieldset key={field} className="rounded-card border border-line bg-white/60 p-3">
            <legend className="px-1 text-xs uppercase tracking-wide text-muted">{field}</legend>
            <div className="flex flex-wrap gap-3 text-sm">
              {fieldReasons.map((reason) => (
                <label key={reason.code} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={(fieldCodes[field] ?? []).includes(reason.code)}
                    onChange={() => toggleFieldCode(field, reason.code)}
                  />
                  {reason.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Внутренняя причина
            <input
              value={internalReason}
              onChange={(event) => setInternalReason(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Видна только команде"
            />
          </label>
          <label className="block text-sm">
            Сообщение бренду
            <input
              value={publicMessage}
              onChange={(event) => setPublicMessage(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Уходит в письмо и в кабинет"
            />
          </label>
        </div>

        {error ? <ErrorBox error={error} /> : null}

        <div className="flex flex-wrap items-center gap-2">
          {DECISIONS.map((decision) => (
            <Button
              key={decision.kind}
              type="button"
              size="sm"
              variant={decision.kind === 'approve' ? 'primary' : 'outline'}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(decision.kind)}
            >
              {decision.label}
            </Button>
          ))}
        </div>
      </div>


      <div className="space-y-2 text-sm">
        <h3 className="font-medium">История решений</h3>
        {events.length === 0 ? (
          <p className="text-muted">Решений модератора по товару ещё не было.</p>
        ) : (
          <ul className="space-y-2">
            {events.map((event) => (
              <li key={event.id} className="rounded-card border border-line bg-white/60 px-4 py-2">
                <p className="font-medium">
                  {ACTION_LABEL[event.action] ?? event.action} ·{' '}
                  {new Date(event.createdAt).toLocaleString('ru-RU')}
                </p>
                {event.decisionCode ? <p>Причина: {event.decisionCode}</p> : null}
                {event.internalReason ? <p>Комментарий: {event.internalReason}</p> : null}
                {event.publicMessage ? <p>Бренду: {event.publicMessage}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Причины, привязанные к полям карточки: поле → список причин. */
function groupByField(dictionary: readonly ModerationReason[]): Record<string, ModerationReason[]> {
  const groups: Record<string, ModerationReason[]> = {};
  for (const reason of dictionary) {
    if (!reason.field) {
      continue;
    }
    const list = groups[reason.field] ?? [];
    list.push(reason);
    groups[reason.field] = list;
  }
  return groups;
}

/** Причины по полям без пустых списков: пустой объект не отправляем. */
function fieldReasonsOf(fieldCodes: Record<string, string[]>): ModerationFieldReasons | null {
  const result: Record<string, string[]> = {};
  for (const [field, codes] of Object.entries(fieldCodes)) {
    if (codes.length > 0) {
      result[field] = codes;
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

