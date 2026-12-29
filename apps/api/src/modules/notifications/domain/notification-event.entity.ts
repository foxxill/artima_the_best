import { AUTH_WELCOME_EVENT } from '../../../shared/kernel/notifications/notification-queue.port.js';

/** Каналы доставки (этап 0.4): письмо (внешний канал) и лента (внутренняя, ADR-0004). */
export const NOTIFICATION_CHANNELS = ['EMAIL', 'IN_APP'] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Статусы outbox: `PENDING` — в очереди, `SENT`/`FAILED` — терминальные (ADR-0010). */
export const OUTBOX_STATUSES = ['PENDING', 'SENT', 'FAILED'] as const;

export type NotificationOutboxStatus = (typeof OUTBOX_STATUSES)[number];

/**
 * Транзакционные события (ADR-0010): следствие действия пользователя — регистрация,
 * оплата, отмена. Отключить их в настройках нельзя (`409 TRANSACTIONAL_TYPE_LOCKED`).
 * Код `auth.welcome` объявлен в kernel-порте: его использует `identity`.
 */
export const TRANSACTIONAL_EVENT_TYPES = [AUTH_WELCOME_EVENT] as const;

export type TransactionalEventType = (typeof TRANSACTIONAL_EVENT_TYPES)[number];

/**
 * Служебные письма о решениях модерации (этап 2.3): их ставит `catalog` через kernel-порт.
 * В настройках пользователя они не показываются — это уведомления владельцу бренда.
 */
export const MODERATION_CHANGES_REQUESTED_EVENT = 'moderation.changes_requested';
export const MODERATION_HIDDEN_EVENT = 'moderation.hidden';

export const MODERATION_EVENT_TYPES = [
  MODERATION_CHANGES_REQUESTED_EVENT,
  MODERATION_HIDDEN_EVENT,
] as const;

export type ModerationEventType = (typeof MODERATION_EVENT_TYPES)[number];

/**
 * Письма по заявке бренда (этапы 3.1–3.2): их ставит `shops` через kernel-порт. В настройках
 * пользователя они не показываются — это служебное письмо заявителю.
 */
export const APPLICATION_SUBMITTED_EVENT = 'application.submitted';
export const APPLICATION_DECISION_EVENT = 'application.decision';

export const APPLICATION_EVENT_TYPES = [
  APPLICATION_SUBMITTED_EVENT,
  APPLICATION_DECISION_EVENT,
] as const;

export type ApplicationEventType = (typeof APPLICATION_EVENT_TYPES)[number];

/**
 * Письма команды бренда (этап 3.4, `AUTH-07`): приглашение в команду ставит `shops`
 * через kernel-порт. В настройках пользователя не показываются — это служебное письмо.
 */
export const TEAM_INVITATION_EVENT = 'team.invitation';

export const TEAM_EVENT_TYPES = [TEAM_INVITATION_EVENT] as const;

export type TeamEventType = (typeof TEAM_EVENT_TYPES)[number];

/**
 * Письма редакции (этап 4.5): автоснятие метки «Выбор редакции» по сроку (`D-17`) и
 * автоскрытие товара из подборки (`CAT-16`). Ставит `editorial` через kernel-порт;
 * в настройках пользователя не показываются — это служебное письмо куратору.
 */
export const EDITORIAL_SELECTION_EXPIRED_EVENT = 'editorial.selection_expired';
export const EDITORIAL_COLLECTION_ITEM_HIDDEN_EVENT = 'editorial.collection_item_hidden';

export const EDITORIAL_EVENT_TYPES = [
  EDITORIAL_SELECTION_EXPIRED_EVENT,
  EDITORIAL_COLLECTION_ITEM_HIDDEN_EVENT,
] as const;

export type EditorialEventType = (typeof EDITORIAL_EVENT_TYPES)[number];

/**
 * Письма о заказах (этап 6.5, `ORD-05`): ссылка отслеживания гостевого заказа.
 * Ставит `orders` через kernel-порт; в настройках пользователя не показываются —
 * это служебное письмо покупателю без аккаунта.
 */
export const ORDER_TRACK_LINK_EVENT = 'order.track_link';

export const ORDER_EVENT_TYPES = [ORDER_TRACK_LINK_EVENT] as const;

export type OrderEventType = (typeof ORDER_EVENT_TYPES)[number];

/**
 * Маркетинговые события: ставятся в outbox только при согласии (`D-03`). Пока модели
 * согласий нет, любая постановка отклоняется `MARKETING_CONSENT_REQUIRED`.
 */
export const MARKETING_EVENT_TYPES = ['marketing.digest'] as const;

export type MarketingEventType = (typeof MARKETING_EVENT_TYPES)[number];

export type NotificationEventType =
  | TransactionalEventType
  | ModerationEventType
  | ApplicationEventType
  | TeamEventType
  | EditorialEventType
  | OrderEventType
  | MarketingEventType;

/** Полный список известных типов: `code` шаблона совпадает с типом события. */
export const KNOWN_EVENT_TYPES = [
  ...TRANSACTIONAL_EVENT_TYPES,
  ...MODERATION_EVENT_TYPES,
  ...APPLICATION_EVENT_TYPES,
  ...TEAM_EVENT_TYPES,
  ...EDITORIAL_EVENT_TYPES,
  ...ORDER_EVENT_TYPES,
  ...MARKETING_EVENT_TYPES,
] as const;

/** Типы, которые пользователь видит и переключает в настройках каналов. */
export const PREFERENCE_EVENT_TYPES = [
  ...TRANSACTIONAL_EVENT_TYPES,
  ...MARKETING_EVENT_TYPES,
] as const;

export function isTransactionalEventType(type: string): type is TransactionalEventType {
  return (TRANSACTIONAL_EVENT_TYPES as readonly string[]).includes(type);
}

export function isModerationEventType(type: string): type is ModerationEventType {
  return (MODERATION_EVENT_TYPES as readonly string[]).includes(type);
}

export function isMarketingEventType(type: string): type is MarketingEventType {
  return (MARKETING_EVENT_TYPES as readonly string[]).includes(type);
}

export function isApplicationEventType(type: string): type is ApplicationEventType {
  return (APPLICATION_EVENT_TYPES as readonly string[]).includes(type);
}

export function isTeamEventType(type: string): type is TeamEventType {
  return (TEAM_EVENT_TYPES as readonly string[]).includes(type);
}

export function isEditorialEventType(type: string): type is EditorialEventType {
  return (EDITORIAL_EVENT_TYPES as readonly string[]).includes(type);
}

export function isOrderEventType(type: string): type is OrderEventType {
  return (ORDER_EVENT_TYPES as readonly string[]).includes(type);
}

export function isKnownEventType(type: string): type is NotificationEventType {
  return (
    isTransactionalEventType(type) ||
    isModerationEventType(type) ||
    isApplicationEventType(type) ||
    isTeamEventType(type) ||
    isEditorialEventType(type) ||
    isOrderEventType(type) ||
    isMarketingEventType(type)
  );
}

/** Значение по умолчанию: транзакционные письма нужны всегда, маркетинг — только по согласию. */
export function defaultChannelPreference(type: NotificationEventType): boolean {
  return !isMarketingEventType(type);
}

/** Строка канальных настроек: пользователь × тип события × канал. */
export interface NotificationPreferenceRecord {
  readonly type: string;
  readonly channel: NotificationChannel;
  readonly enabled: boolean;
}

/** Изменение одной настройки: тип события обязан быть известным (проверяет DTO). */
export interface NotificationPreferenceEntry {
  readonly type: NotificationEventType;
  readonly enabled: boolean;
}

/**
 * Итоговый вид канальных настроек для API: известные типы с дефолтами, поверх — строки
 * пользователя. Транзакционные типы принудительно включены: даже строка `false` в БД
 * (например, после ручной правки) не должна отключать письмо о регистрации.
 */
export function resolveChannelPreferences(
  records: readonly NotificationPreferenceRecord[],
): Readonly<Record<string, boolean>> {
  const view: Record<string, boolean> = {};
  for (const type of PREFERENCE_EVENT_TYPES) {
    view[type] = defaultChannelPreference(type);
  }
  for (const record of records) {
    if (record.channel !== 'EMAIL' || !isKnownEventType(record.type)) {
      continue;
    }
    if (isTransactionalEventType(record.type)) {
      view[record.type] = true;
      continue;
    }
    view[record.type] = record.enabled;
  }
  return view;
}
