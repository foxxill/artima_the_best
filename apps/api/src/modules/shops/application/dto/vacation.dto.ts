import { z } from 'zod';
import { VACATION_MODES } from '../../../../shared/kernel/schedule/vacation.js';
import { VACATION_MESSAGE_MAX_LENGTH } from '../../domain/vacation.js';

/** Дата в ISO-8601: `Date.parse` принимает и `Z`, и смещение зоны. */
const isoDate = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Нужна дата в формате ISO-8601')
  .transform((value) => new Date(value));

/**
 * Отпуск бренда (этап 3.6, `STF-59`, `STU-21`): `set` — включить или запланировать
 * окно с режимом и сообщением, `cancel` — выключить и вернуться к продажам.
 */
export const setVacationSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set'),
    from: isoDate,
    to: isoDate,
    mode: z.enum(VACATION_MODES),
    message: z.string().trim().max(VACATION_MESSAGE_MAX_LENGTH).nullish(),
  }),
  z.object({ action: z.literal('cancel') }),
]);

export type SetVacationBody = z.infer<typeof setVacationSchema>;