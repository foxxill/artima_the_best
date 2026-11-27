import { z } from 'zod';
import { isValidEmail, normalizeEmail } from '../../domain/email.js';

export const registerSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(320)
    .transform(normalizeEmail)
    .refine(isValidEmail, { message: 'Некорректный email' }),
  password: z
    .string()
    .min(8, 'Пароль должен быть не короче 8 символов')
    .max(128, 'Пароль должен быть не длиннее 128 символов'),
});

export type RegisterBody = z.infer<typeof registerSchema>;
