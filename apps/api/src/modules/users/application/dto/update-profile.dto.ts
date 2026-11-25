import { z } from 'zod';

/** `trim` до проверки длины: пробелы по краям не считаются содержимым. */
const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(min).max(max));

const phone = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().regex(/^\+?[0-9 ()-]{7,20}$/, 'Телефон: цифры, пробел, скобки и дефис'));

export const updateProfileSchema = z
  .object({
    displayName: trimmed(1, 80).nullable().optional(),
    phone: phone.nullable().optional(),
    avatarUrl: z.httpUrl().max(500).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно хотя бы одно поле',
  });

export type UpdateProfileBody = z.infer<typeof updateProfileSchema>;
