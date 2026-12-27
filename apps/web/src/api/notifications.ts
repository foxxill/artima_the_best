import { apiRequest } from './client';
import type {
  NotificationFeed,
  NotificationPreferences,
  NotificationPreferencesView,
} from './types';

/** Лента текущего пользователя (этап 4 «Кабинеты v1»): события, счётчик и настройки. */
export function getNotifications(): Promise<NotificationFeed> {
  return apiRequest<NotificationFeed>('/me/notifications');
}

/** Отметка просмотра ленты: `204`, счётчик колокольчика обнуляется. */
export function markNotificationsSeen(): Promise<void> {
  return apiRequest<void>('/me/notifications/seen', { method: 'POST' });
}

/** Частичное обновление переключателей: не переданные поля не меняются. */
export function updateNotificationPreferences(
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferencesView> {
  return apiRequest<NotificationPreferencesView>('/me/notifications/preferences', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}
