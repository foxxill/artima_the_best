import { z } from 'zod';
import { isValidEmail, normalizeEmail } from '../../domain/email.js';

export const loginSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(320)
    .transform(normalizeEmail)
    .refine(isValidEmail, { message: 'Некорректный email' }),
  password: z.string().min(1).max(128),
});

export type LoginBody = z.infer<typeof loginSchema>;
