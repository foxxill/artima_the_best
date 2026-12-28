import { z } from 'zod';
import { SHOP_STATUSES } from '../../domain/shop.entity.js';
import { trimmed } from './shop.dto.js';

/** Пустая строка превращается в `null`: в БД «нет значения» — это NULL, а не `''`. */
const optionalText = (max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(max))
    .transform((value) => (value.length === 0 ? null : value));

/** Предел размера черновика: мастер шлёт его целиком при каждом автосохранении. */
const MAX_DRAFT_BYTES = 64_000;

const mediaIdSchema = z.string().trim().min(1).max(64);
const categoryIdSchema = z.string().trim().min(1).max(64);

/** Блок «Контакт» (PRODUCT_MAP §4.1). */
const contactSchema = z.object({
  name: trimmed(2, 100),
  role: trimmed(2, 100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  phone: trimmed(5, 30),
});

/** Блок «Бренд». */
const brandSchema = z.object({
  name: trimmed(2, 100),
  year: z.number().int().min(1800).max(2100).optional(),
  country: trimmed(2, 100),
  websiteUrl: z.httpUrl().max(500).optional(),
  socialLinks: z.array(z.httpUrl().max(500)).max(10).default([]),
  description: trimmed(20, 1000),
  aesthetics: trimmed(10, 1000),
});

/** Блок «Юридические данные»: проверка регистрационных данных — на KYC (этап 3.3). */
const legalSchema = z.object({
  entityType: z.enum(['SELF_EMPLOYED', 'IP', 'LLC', 'OTHER']),
  registrationData: trimmed(2, 200),
  country: trimmed(2, 100),
});

/** Блок «Категории и ценовой диапазон»: суммы — целые копейки. */
const categoriesSchema = z
  .object({
    primary: z.array(categoryIdSchema).min(1).max(3),
    additional: z.array(categoryIdSchema).max(6).default([]),
    priceFromMinor: z.number().int().min(0).max(1_000_000_000),
    priceToMinor: z.number().int().min(0).max(1_000_000_000),
  })
  .refine((value) => value.priceFromMinor <= value.priceToMinor, {
    message: 'Нижняя граница цены больше верхней',
    path: ['priceToMinor'],
  });

/** Работа портфолио: 5–15 работ, у каждой минимум один файл `media`. */
const portfolioWorkSchema = z.object({
  title: trimmed(2, 120),
  materials: trimmed(2, 200),
  technique: trimmed(2, 200),
  maker: trimmed(2, 200),
  mediaIds: z.array(mediaIdSchema).min(1).max(5),
});

const portfolioSchema = z.object({
  works: z.array(portfolioWorkSchema).min(5).max(15),
});

/** Блок «Авторство и права». */
const authorshipSchema = z.object({
  statement: trimmed(20, 1000),
  imageRightsConfirmed: z.literal(true),
  trademark: optionalText(200).optional(),
  collaborations: optionalText(500).optional(),
});

/** Блок «Производство и ёмкость». */
const productionSchema = z.object({
  where: trimmed(10, 1000),
  kind: z.enum(['OWN', 'PARTNER', 'HANDMADE', 'SMALL_BATCH', 'INDUSTRIAL_AUTHOR']),
  capacityPerMonth: z.number().int().min(1).max(100_000),
});

/** Блок «Логистика». */
const logisticsSchema = z.object({
  shipFromCity: trimmed(2, 100),
  deliveryZones: z.array(trimmed(2, 100)).min(1).max(20),
  carriers: z.array(trimmed(2, 100)).min(1).max(10),
  handlingDays: z.number().int().min(1).max(60),
});

/** Блок «Политики»: готовность к стандарту возвратов и SLA. */
const policiesSchema = z.object({
  returnsStandard: z.literal(true),
  sla: z.literal(true),
});

/** Блок «Согласия»: правила маркетплейса и обработка данных. */
const consentsSchema = z.object({
  marketplaceRules: z.literal(true),
  personalData: z.literal(true),
});

/** Блок «Дополнительно»: пресса, выставки, рекомендации (N-13). */
const extraSchema = z
  .object({
    press: optionalText(500).optional(),
    exhibitions: optionalText(500).optional(),
    recommendations: optionalText(500).optional(),
  })
  .optional();

/** Полный состав заявки (STF-01): проверяется при подаче `POST …/submit`. */
export const applicationPayloadSchema = z.object({
  contact: contactSchema,
  brand: brandSchema,
  legal: legalSchema,
  categories: categoriesSchema,
  portfolio: portfolioSchema,
  authorship: authorshipSchema,
  production: productionSchema,
  logistics: logisticsSchema,
  policies: policiesSchema,
  consents: consentsSchema,
  extra: extraSchema,
});

export type ApplicationPayload = z.infer<typeof applicationPayloadSchema>;

/** Автосохранение черновика: payload неполный, поэтому проверяются только форма и размер. */
export const applicationDraftSchema = z.object({
  payload: z
    .record(z.string(), z.unknown())
    .refine((value) => JSON.stringify(value).length <= MAX_DRAFT_BYTES, {
      message: 'Черновик слишком большой',
    }),
});

export type ApplicationDraftBody = z.infer<typeof applicationDraftSchema>;

/** Подача: payload необязателен — без него берётся сохранённый черновик. */
export const applicationSubmitSchema = z
  .object({
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .default({});

export type ApplicationSubmitBody = z.infer<typeof applicationSubmitSchema>;

/** Сообщение заявителя куратору. */
export const applicationMessageSchema = z.object({
  body: trimmed(1, 2000),
});

export type ApplicationMessageBody = z.infer<typeof applicationMessageSchema>;

/** Действия модератора: `SUBMIT`/`WITHDRAW` сюда не входят — их делает сам бренд. */
export const DECISION_ACTIONS = [
  'APPROVE',
  'REQUEST_CHANGES',
  'REJECT',
  'WAITLIST',
  'SUSPEND',
  'REINSTATE',
  'RECHECK',
] as const;

export const shopDecisionSchema = z.object({
  action: z.enum(DECISION_ACTIONS),
  internalReason: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(1000).optional(),
  /** Срок повторной подачи после отказа, дней (по умолчанию 90). */
  reapplyAfterDays: z.number().int().min(1).max(365).optional(),
});

export type ShopDecisionBody = z.infer<typeof shopDecisionSchema>;

/** Фильтр очереди модерации: по умолчанию бренды, ожидающие решения. */
export const shopQueueQuerySchema = z.object({
  status: z.enum(SHOP_STATUSES).optional(),
});

export type ShopQueueQuery = z.infer<typeof shopQueueQuerySchema>;
