import { z } from 'zod';

/**
 * Согласие на обучение моделей (`ACC-20`, §6.4, этап 5.4): opt-in по умолчанию
 * выключен, пользователь включает его явно.
 */
export const aiTrainingSchema = z.object({
  optIn: z.boolean(),
});

export type AiTrainingBody = z.infer<typeof aiTrainingSchema>;
