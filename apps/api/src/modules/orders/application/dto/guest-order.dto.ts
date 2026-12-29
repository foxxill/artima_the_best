import { z } from 'zod';

/** `POST /api/track/orders` (этап 6.5, `ORD-05`): email и номер заказа. */
export const trackRequestSchema = z.object({
  email: z.email().max(320),
  orderNumber: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(3).max(64)),
});

export type TrackRequestBody = z.infer<typeof trackRequestSchema>;

/** `POST /api/orders/:id/guest-actions`: действие по ссылке из письма. */
export const guestActionSchema = z.object({
  token: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(32).max(64)),
  action: z.enum(['cancel', 'problem']),
  reason: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(500))
    .transform((value) => (value.length === 0 ? null : value))
    .optional(),
});

export type GuestActionBody = z.infer<typeof guestActionSchema>;

/** `POST /api/auth/claim-orders` (`CRT-20`): привязка заказов по magic-link. */
export const claimOrdersSchema = z.object({
  token: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(32).max(64)),
});

export type ClaimOrdersBody = z.infer<typeof claimOrdersSchema>;
