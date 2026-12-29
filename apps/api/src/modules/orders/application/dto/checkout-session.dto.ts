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

/** Шаг `COM-02`: контакт покупателя. */
export const checkoutContactSchema = z.object({
  contactName: trimmed(2, 100),
  contactPhone: trimmed(5, 30),
  notes: optionalText(500).optional(),
});

export type CheckoutContactBody = z.infer<typeof checkoutContactSchema>;

/** Шаг `COM-03`: адрес и метод доставки по каждому бренду. */
export const checkoutShippingSchema = z.object({
  address: z
    .object({
      line: trimmed(5, 500),
      city: optionalText(100).optional(),
      region: optionalText(100).optional(),
    })
    .optional(),
  delivery: z
    .array(
      z.object({
        shopId: z.string().min(1),
        methodId: z.string().min(1).max(120),
        address: optionalText(500).optional(),
      }),
    )
    .min(1),
});

export type CheckoutShippingBody = z.infer<typeof checkoutShippingSchema>;

/** Шаг `COM-04`: способ оплаты и обязательные согласия (`CRT-15`). */
export const checkoutPaymentSchema = z.object({
  paymentMethod: z.enum(['fake', 'sbp', 'card']).default('fake'),
  consents: z.object({
    offer: z.boolean(),
    privacy: z.boolean(),
  }),
});

export type CheckoutPaymentBody = z.infer<typeof checkoutPaymentSchema>;
