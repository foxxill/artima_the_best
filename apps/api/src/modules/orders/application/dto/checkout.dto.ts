import { z } from 'zod';

const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

const optionalText = (max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(max))
    .transform((value) => (value.length === 0 ? null : value));

export const checkoutSchema = z
  .object({
    /** Сессия оформления (этап 6.2): контакт, доставка и согласия берутся из неё. */
    sessionId: z.string().min(1).optional(),
    /** Гостевой checkout (этап 6.5, `CRT-06`): email для ссылки отслеживания. */
    buyerEmail: z.email().max(320).optional(),
    contactName: trimmed(2, 100).optional(),
    contactPhone: trimmed(5, 30).optional(),
    delivery: z
      .array(
        z.object({
          shopId: z.string().min(1),
          method: z.enum(['pickup', 'shipping']),
          address: optionalText(500).optional(),
        }),
      )
      .min(1)
      .optional(),
    notes: optionalText(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.sessionId) {
      return;
    }
    if (!value.contactName) {
      ctx.addIssue({ code: 'custom', path: ['contactName'], message: 'Укажите имя' });
    }
    if (!value.contactPhone) {
      ctx.addIssue({ code: 'custom', path: ['contactPhone'], message: 'Укажите телефон' });
    }
    if (!value.delivery || value.delivery.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['delivery'], message: 'Укажите способ получения' });
    }
  });

export type CheckoutBody = z.infer<typeof checkoutSchema>;

export const paySchema = z.object({
  action: z.enum(['approve', 'decline']),
});

export type PayBody = z.infer<typeof paySchema>;

export const shipSchema = z.object({
  carrierName: optionalText(100).optional(),
  trackingNumber: optionalText(100).optional(),
});

export type ShipBody = z.infer<typeof shipSchema>;

export const cancelSchema = z.object({
  reason: optionalText(500).optional(),
});

export type CancelBody = z.infer<typeof cancelSchema>;