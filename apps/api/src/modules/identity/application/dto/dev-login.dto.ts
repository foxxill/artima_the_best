import { z } from 'zod';
import { isValidEmail, normalizeEmail } from '../../domain/email.js';

export const devLoginSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(320)
    .transform(normalizeEmail)
    .refine(isValidEmail, { message: 'Некорректный email' }),
});

export type DevLoginBody = z.infer<typeof devLoginSchema>;
