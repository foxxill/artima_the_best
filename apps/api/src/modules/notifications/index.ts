export { NotificationsModule } from './notifications.module.js';
export { NotificationService } from './application/notification.service.js';
export { NotificationOutboxWorker } from './application/notification-outbox.worker.js';
export type { NotificationOutboxRunResult } from './application/notification-outbox.worker.js';
export type {
  NotificationFeed,
  NotificationPreferencesView,
} from './application/notification.service.js';
export type { UpdateNotificationPreferencesBody } from './application/dto/notification.dto.js';
export {
  KNOWN_EVENT_TYPES,
  MARKETING_EVENT_TYPES,
  NOTIFICATION_CHANNELS,
  OUTBOX_STATUSES,
  TRANSACTIONAL_EVENT_TYPES,
} from './domain/notification-event.entity.js';
export type {
  NotificationChannel,
  NotificationEventType,
  NotificationOutboxStatus,
  NotificationPreferenceRecord,
} from './domain/notification-event.entity.js';
export type { ClaimedNotification } from './domain/notification-outbox.entity.js';
export {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_FEED_LIMIT,
  NOTIFICATION_FEED_WINDOW_DAYS,
  NOTIFICATION_TYPES,
  ORDER_STATUS_LABELS,
} from './domain/notification.entity.js';
export type {
  NotificationItem,
  NotificationPreferences,
  NotificationPreferencesPatch,
  NotificationSettingRecord,
  NotificationType,
} from './domain/notification.entity.js';
