import { z } from 'zod';

/**
 * Опрос статуса KYC/KYB (этап 3.3): `action` — решение fake-провайдера в режиме
 * `manual` (`ST-03`); в `auto` проверка подтверждается сама и действие не нужно.
 */
export const verificationRefreshSchema = z
  .object({
    action: z.enum(['approve', 'decline']).optional(),
  })
  .default({});

export type VerificationRefreshBody = z.infer<typeof verificationRefreshSchema>;
