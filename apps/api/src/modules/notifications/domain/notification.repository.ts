import type {
  NotificationPreferencesPatch,
  NotificationSettingRecord,
} from './notification.entity.js';

/**
 * Настройки уведомлений (этап 4 «Кабинеты v1»). Лента нигде не хранится: события
 * собираются из данных владельцев, поэтому порт отвечает только за строку настроек.
 * Отсутствие строки означает «всё включено» — первый `PATCH`/`seen` её создаёт.
 */
export abstract class NotificationRepository {
  abstract findSetting(userId: string): Promise<NotificationSettingRecord | null>;

  /** Отметка просмотра ленты: `lastSeenAt = now`, строки нет — создаётся. */
  abstract markSeen(userId: string, seenAt: Date): Promise<void>;

  /** Частичное обновление переключателей; возвращает полное состояние настроек. */
  abstract updatePreferences(
    userId: string,
    patch: NotificationPreferencesPatch,
  ): Promise<NotificationSettingRecord>;
}
