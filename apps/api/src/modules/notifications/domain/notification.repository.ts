import type {
  NotificationPreferenceEntry,
  NotificationPreferenceRecord,
} from './notification-event.entity.js';
import type {
  NotificationPreferencesPatch,
  NotificationSettingRecord,
} from './notification.entity.js';

/**
 * Настройки уведомлений. Лента нигде не хранится: события собираются из данных
 * владельцев, поэтому строки `NotificationSetting` отвечают только за переключатели
 * и `lastSeenAt`. Отсутствие строки означает «всё включено» — первый `PATCH`/`seen`
 * её создаёт.
 *
 * Канальные настройки писем (этап 0.4, ADR-0010) живут отдельно — в
 * `NotificationPreference`: ключ там `(userId, type, channel)`, а типы — коды событий
 * матрицы §5.17, а не источники ленты.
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

  /** Строки канальных настроек пользователя: отсутствие строки — значение по умолчанию. */
  abstract listChannelPreferences(userId: string): Promise<NotificationPreferenceRecord[]>;

  /** Идемпотентный upsert одной настройки: повторный `PATCH` не плодит строки. */
  abstract setChannelPreference(
    userId: string,
    entry: NotificationPreferenceEntry,
    channel: 'EMAIL',
  ): Promise<void>;
}

