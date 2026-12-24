import { z } from 'zod';
import { ORDER_STATUSES } from '../../domain/order.entity.js';

/** `GET /api/admin/orders`: поиск по номеру, фильтры и keyset-пагинация (этап 6 «Демо v2»). */
export const adminOrdersQuerySchema = z.object({
  q: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(40))
    .optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  shopId: z.string().min(1).max(64).optional(),
  buyerUserId: z.string().min(1).max(64).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type AdminOrdersQuery = z.infer<typeof adminOrdersQuerySchema>;