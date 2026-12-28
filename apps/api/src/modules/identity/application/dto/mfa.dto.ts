import { z } from 'zod';

/** Код 2FA: 6 цифр из приложения или резервный код `XXXXX-XXXXX` (этап 3.5). */
const mfaCode = z
  .string()
  .trim()
  .min(6)
  .max(20)
  .transform((value) => value.toUpperCase());

export const mfaCodeSchema = z.object({ code: mfaCode });

export type MfaCodeBody = z.infer<typeof mfaCodeSchema>;

/** Подтверждение входа: одноразовый токен из ответа `login` плюс код 2FA. */
export const mfaChallengeSchema = z.object({
  challengeToken: z.string().min(1).max(4096),
  code: mfaCode,
});

export type MfaChallengeBody = z.infer<typeof mfaChallengeSchema>;