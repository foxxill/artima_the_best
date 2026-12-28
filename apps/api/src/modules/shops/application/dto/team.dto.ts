import { z } from 'zod';
import { INVITABLE_SHOP_ROLES } from '../../domain/shop-permissions.js';

/** Приглашение в команду бренда (этап 3.4, `STU-29`): email + роль из матрицы §4.10. */
export const inviteMemberSchema = z.object({
  email: z.string().min(3).max(320),
  role: z.enum(INVITABLE_SHOP_ROLES),
});

export type InviteMemberBody = z.infer<typeof inviteMemberSchema>;

/** Смена роли участника: владельцем стать нельзя, поэтому набор ролей тот же. */
export const updateMemberRoleSchema = z.object({
  role: z.enum(INVITABLE_SHOP_ROLES),
});

export type UpdateMemberRoleBody = z.infer<typeof updateMemberRoleSchema>;

/**
 * Принятие приглашения (`AUTH-07`): вошедшему пароль не нужен, а новый аккаунт
 * регистрируется тем же паролем, что и `POST /api/auth/register`. Пустое тело
 * допустимо: Express 5 не создаёт `req.body` без тела запроса.
 */
export const acceptInvitationSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Пароль должен быть не короче 8 символов')
      .max(128, 'Пароль должен быть не длиннее 128 символов')
      .optional(),
  })
  .default({});

export type AcceptInvitationBody = z.infer<typeof acceptInvitationSchema>;
