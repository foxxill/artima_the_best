import { z } from 'zod';
import { SHOP_STATUSES } from '../../domain/shop.entity.js';
import { trimmed } from './shop.dto.js';

/** ИНН юрлица — 10 цифр, ИП — 12. */
const innSchema = z
  .string()
  .trim()
  .regex(/^\d{10}$|^\d{12}$/, { message: 'ИНН: 10 или 12 цифр' });

/** Заявка бренда на допуск (`POST /shops/me/application`). */
export const brandApplicationSchema = z.object({
  legalName: trimmed(2, 200),
  inn: innSchema,
  contactPerson: trimmed(2, 100),
  contactEmail: z.string().trim().toLowerCase().pipe(z.email()),
  portfolioUrls: z.array(z.httpUrl().max(500)).max(10),
  productionDescription: trimmed(20, 2000),
  returnPolicy: trimmed(20, 2000),
  rightsConfirmed: z.literal(true),
});

export type BrandApplicationBody = z.infer<typeof brandApplicationSchema>;

/** Действия модератора: `SUBMIT` сюда не входит — его делает сам бренд. */
export const DECISION_ACTIONS = [
  'APPROVE',
  'REQUEST_CHANGES',
  'REJECT',
  'SUSPEND',
  'REINSTATE',
  'RECHECK',
] as const;

export const shopDecisionSchema = z.object({
  action: z.enum(DECISION_ACTIONS),
  internalReason: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(1000).optional(),
});

export type ShopDecisionBody = z.infer<typeof shopDecisionSchema>;

/** Фильтр очереди модерации: по умолчанию бренды, ожидающие решения. */
export const shopQueueQuerySchema = z.object({
  status: z.enum(SHOP_STATUSES).optional(),
});

export type ShopQueueQuery = z.infer<typeof shopQueueQuerySchema>;
