import { z } from 'zod';
import { MAX_BLOCK_LINKS, MAX_BLOCK_MEDIA, SHOP_BLOCK_TYPES } from '../../domain/space.js';
import { trimmed } from './shop.dto.js';

/** Цвет обложки: только `#RRGGBB`, иначе контраст не посчитать. */
const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Цвет в формате #RRGGBB');

const blockLinkSchema = z.object({
  url: z.httpUrl().max(500),
  label: trimmed(1, 80),
});

/** Доп. данные блока: цвета обложки, внешние ссылки, alt-тексты медиа. */
const blockContentSchema = z
  .object({
    textColor: hexColorSchema.optional(),
    overlayColor: hexColorSchema.optional(),
    links: z.array(blockLinkSchema).max(MAX_BLOCK_LINKS).optional(),
    alts: z.array(z.string().trim().max(200)).max(MAX_BLOCK_MEDIA).optional(),
  })
  .strict();

/** Пустая строка — `null`: в БД «нет текста» — это NULL. */
const optionalText = (max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(max))
    .transform((value) => (value.length === 0 ? null : value));

const blockSchema = z.object({
  type: z.enum(SHOP_BLOCK_TYPES),
  title: optionalText(200).nullable().optional(),
  body: optionalText(4000).nullable().optional(),
  mediaIds: z.array(z.string().trim().min(1).max(64)).max(MAX_BLOCK_MEDIA).default([]),
  content: blockContentSchema.nullable().optional(),
});

/**
 * `PUT /api/studio/space`: блоки в порядке показа, необязательные существенные
 * поля (`name`, `logoMediaId` — уходят на модерацию) и согласие с предупреждением
 * контраста обложки (`acceptContrastWarning`).
 */
export const saveSpaceSchema = z.object({
  blocks: z.array(blockSchema).max(SHOP_BLOCK_TYPES.length),
  name: trimmed(2, 100).optional(),
  logoMediaId: z.string().trim().min(1).max(64).optional(),
  acceptContrastWarning: z.boolean().optional(),
});

export type SaveSpaceBody = z.infer<typeof saveSpaceSchema>;

/** Решение по существенной правке (`STF-10`): отклонение требует причины. */
export const revisionDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: optionalText(1000).nullable().optional(),
});

export type RevisionDecisionBody = z.infer<typeof revisionDecisionSchema>;
