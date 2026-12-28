import type { ApplicationReason, ShopModerationEvent } from '../../api/types';
import { SHOP_STATUS_LABEL } from '../seller/labels';
import { CHECKLIST_CRITERIA } from './applicationTemplates';

/** Событие истории решений бренда: причина из словаря, сообщение и чек-лист (этап 3.2). */
export function BrandEventItem({
  event,
  reasons,
}: {
  readonly event: ShopModerationEvent;
  readonly reasons: readonly ApplicationReason[];
}) {
  const reason = event.reasonCode
    ? reasons.find((item) => item.code === event.reasonCode)
    : undefined;
  const failed = event.checklist
    ? CHECKLIST_CRITERIA.filter((criterion) => event.checklist?.[criterion.code] === 'FAIL')
    : [];

  return (
    <li className="rounded-card border border-line bg-white/60 px-4 py-2">
      <p className="font-medium">
        {SHOP_STATUS_LABEL[event.fromStatus]} → {SHOP_STATUS_LABEL[event.toStatus]} ·{' '}
        {event.action}
      </p>
      <p className="text-xs text-muted">{new Date(event.createdAt).toLocaleString('ru-RU')}</p>
      {reason ? <p>Причина: {reason.label}</p> : null}
      {event.internalReason ? <p>Комментарий: {event.internalReason}</p> : null}
      {event.publicMessage ? <p>Бренду: {event.publicMessage}</p> : null}
      {event.checklist ? (
        <p className="text-xs text-muted">
          Чек-лист:{' '}
          {failed.length === 0
            ? 'все критерии пройдены'
            : `провалено — ${failed.map((criterion) => criterion.label).join(', ')}`}
        </p>
      ) : null}
    </li>
  );
}
