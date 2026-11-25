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

export const checkoutSchema = z.object({
  contactName: trimmed(2, 100),
  contactPhone: trimmed(5, 30),
  delivery: z
    .array(
      z.object({
        shopId: z.string().min(1),
        method: z.enum(['pickup', 'shipping']),
        address: optionalText(500).optional(),
      }),
    )
    .min(1),
  notes: optionalText(500).optional(),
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