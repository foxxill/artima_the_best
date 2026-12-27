export { NotificationsModule } from './notifications.module.js';
export { NotificationService } from './application/notification.service.js';
export type {
  NotificationFeed,
  NotificationPreferencesView,
} from './application/notification.service.js';
export type { UpdateNotificationPreferencesBody } from './application/dto/notification.dto.js';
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
