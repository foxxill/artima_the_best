import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getNotifications,
  markNotificationsSeen,
  updateNotificationPreferences,
} from '../../api/notifications';
import type { NotificationPreferences } from '../../api/types';
import { useSession } from '../../app/session';

export const notificationsRoot = ['notifications'] as const;

/**
 * Лента уведомлений (этап 4 «Кабинеты v1»): запрос только для вошедшего,
 * `staleTime` 60 с — колокольчик не должен дёргать API на каждой навигации.
 */
export function useNotifications() {
  const session = useSession();
  return useQuery({
    queryKey: notificationsRoot,
    queryFn: getNotifications,
    enabled: session.data != null,
    staleTime: 60_000,
  });
}

/** Счётчик непрочитанных для колокольчика и кабинета бренда. */
export function useUnseenNotifications(): number {
  const query = useNotifications();
  return query.data?.unseenCount ?? 0;
}

/** Открытие ленты: отметка `seen` и инвалидация — счётчик гаснет сразу. */
export function useMarkNotificationsSeen() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: markNotificationsSeen,
    onSuccess: () => client.invalidateQueries({ queryKey: notificationsRoot }),
  });
}

export function useUpdateNotificationPreferences() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<NotificationPreferences>) =>
      updateNotificationPreferences(patch),
    onSuccess: () => client.invalidateQueries({ queryKey: notificationsRoot }),
  });
}
