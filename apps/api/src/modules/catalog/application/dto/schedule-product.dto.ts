import { z } from 'zod';

/** Предел планирования: дальше 90 дней расписание теряет смысл (этап 7). */
export const MAX_SCHEDULE_DAYS = 90;

/**
 * Дата публикации: ISO-8601 строка с временной зоной. `Date.parse` принимает и `Z`,
 * и смещение; сервер всё равно сравнивает момент времени, а не строку.
 */
export const scheduleProductSchema = z.object({
  publishAt: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Нужна дата в формате ISO-8601'),
});

export type ScheduleProductBody = z.infer<typeof scheduleProductSchema>;
