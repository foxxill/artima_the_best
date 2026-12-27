import { z } from 'zod';

/**
 * Патч настроек уведомлений (этап 4 «Кабинеты v1»): все поля необязательны,
 * не переданное значение не меняется. Пустой патч допустим — вернёт текущее состояние.
 */
export const updateNotificationPreferencesSchema = z.object({
  newProduct: z.boolean().optional(),
  orderStatus: z.boolean().optional(),
  backInStock: z.boolean().optional(),
  newOrder: z.boolean().optional(),
});

export type UpdateNotificationPreferencesBody = z.infer<
  typeof updateNotificationPreferencesSchema
>;
