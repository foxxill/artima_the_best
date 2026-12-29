import { z } from 'zod';

const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

const money = z.number().int().min(0).max(100_000_000);
const days = z.number().int().min(0).max(365);

export const shippingMethodSchema = z
  .object({
    code: trimmed(1, 40),
    name: trimmed(1, 100),
    kind: z.enum(['COURIER', 'POST', 'PICKUP']),
    tariffKind: z.enum(['FIX', 'PER_ITEM', 'WEIGHT', 'FREE_FROM']),
    tariffMinor: money,
    freeFromMinor: money.nullable().optional(),
    minDays: days,
    maxDays: days,
    zones: z.array(trimmed(1, 100)).max(100).default([]),
    isActive: z.boolean().default(true),
  })
  .refine((method) => method.maxDays >= method.minDays, {
    message: 'Максимальный срок не может быть меньше минимального',
    path: ['maxDays'],
  });

export type ShippingMethodBody = z.infer<typeof shippingMethodSchema>;

export const shippingProfileSchema = z.object({
  handlingDays: days,
  freeFromMinor: money.nullable().optional(),
  minOrderMinor: money.nullable().optional(),
  isActive: z.boolean().default(true),
  methods: z.array(shippingMethodSchema).max(20),
});

export type ShippingProfileBody = z.infer<typeof shippingProfileSchema>;
