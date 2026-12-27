import { z } from 'zod';

/**
 * Канальные настройки писем (этап 0.4): ключи — коды событий матрицы §5.17.
 * `strictObject` обязателен: неизвестный код — ошибка, а не тихо отброшенное поле,
 * иначе клиент считал бы настройку сохранённой.
 */
export const notificationEmailPreferencesSchema = z
  .strictObject({
    'auth.welcome': z.boolean().optional(),
    'marketing.digest': z.boolean().optional(),
  })
  .optional();

/**
 * Патч настроек уведомлений: все поля необязательны, не переданное значение не меняется.
 * Пустой патч допустим — вернёт текущее состояние. Переключатели ленты (`newProduct`…)
 * живут в `NotificationSetting`, объект `email` — канальные настройки (ADR-0010).
 */
export const updateNotificationPreferencesSchema = z.object({
  newProduct: z.boolean().optional(),
  orderStatus: z.boolean().optional(),
  backInStock: z.boolean().optional(),
  newOrder: z.boolean().optional(),
  email: notificationEmailPreferencesSchema,
});

export type UpdateNotificationPreferencesBody = z.infer<
  typeof updateNotificationPreferencesSchema
>;

