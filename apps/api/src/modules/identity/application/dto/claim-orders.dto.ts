import { z } from 'zod';

/**
 * `POST /api/auth/claim-orders` (`CRT-20`, этап 6.5): привязка гостевых заказов
 * к аккаунту по magic-link из письма. Токен — тот же формат, что в ссылке `/track/:token`.
 */
export const claimOrdersSchema = z.object({
  token: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(32).max(64)),
});

export type ClaimOrdersBody = z.infer<typeof claimOrdersSchema>;
