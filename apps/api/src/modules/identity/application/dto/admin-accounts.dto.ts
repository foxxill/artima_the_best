import { z } from 'zod';
import {
  ACCOUNT_STATUSES,
  ADMIN_ACCOUNT_STATUSES,
  ROLES,
} from '../../domain/account.entity.js';

/** `GET /api/admin/accounts`: поиск по email, фильтры и keyset-пагинация (этап 5 «Демо v2»). */
export const listAdminAccountsQuerySchema = z.object({
  q: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(120))
    .optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  role: z.enum(ROLES).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListAdminAccountsQuery = z.infer<typeof listAdminAccountsQuerySchema>;

/** `PATCH /api/admin/accounts/:id/status`: только `ACTIVE` или `BLOCKED`. */
export const setAccountStatusSchema = z.object({
  status: z.enum(ADMIN_ACCOUNT_STATUSES),
});

export type SetAccountStatusBody = z.infer<typeof setAccountStatusSchema>;