import { z } from 'zod';
import { STAFF_ROLES } from '../../domain/account.entity.js';

export const setStaffRolesSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  roles: z
    .array(z.enum(STAFF_ROLES))
    .max(STAFF_ROLES.length)
    .refine((roles) => new Set(roles).size === roles.length, {
      message: 'Роли не должны повторяться',
    }),
});

export type SetStaffRolesBody = z.infer<typeof setStaffRolesSchema>;
