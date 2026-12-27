import { z } from 'zod';

/** `trim` до проверки длины: пробелы по краям не считаются содержимым. */
const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

/**
 * Необязательные поля адреса: пустая строка из формы означает «не заполнено»,
 * поэтому `''` приводится к `null` (в `PATCH` это ещё и «очистить»).
 */
const optionalText = (max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(max))
    .transform((value) => (value.length === 0 ? null : value))
    .nullable()
    .optional();

/** Правило телефона зеркалит профиль покупателя. */
const phone = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().regex(/^\+?[0-9 ()-]{7,20}$/, 'Телефон: цифры, пробел, скобки и дефис'));

export const createAddressSchema = z.object({
  recipientName: trimmed(2, 100),
  phone,
  city: trimmed(2, 100),
  street: trimmed(3, 200),
  building: optionalText(30),
  apartment: optionalText(20),
  postalCode: optionalText(12),
  comment: optionalText(200),
  isDefault: z.boolean().optional(),
});

export const updateAddressSchema = z
  .object({
    recipientName: trimmed(2, 100).optional(),
    phone: phone.optional(),
    city: trimmed(2, 100).optional(),
    street: trimmed(3, 200).optional(),
    building: optionalText(30),
    apartment: optionalText(20),
    postalCode: optionalText(12),
    comment: optionalText(200),
    isDefault: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно хотя бы одно поле',
  });

export type CreateAddressBody = z.infer<typeof createAddressSchema>;
export type UpdateAddressBody = z.infer<typeof updateAddressSchema>;
