import { z } from 'zod';
import { BANNER_LEVELS } from '../../domain/system-state.entity.js';

/** Дата в ISO-8601: `Date.parse` принимает и `Z`, и смещение зоны. */
const isoDate = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Нужна дата в формате ISO-8601');

/**
 * Патч флага (этап 0.3): меняются только включённость и комментарий, ключ и область —
 * свойства, которые задаёт разработчик. Пустой патч бессмысленен и отклоняется.
 */
export const featureFlagPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    comment: z.string().trim().max(300).nullable().optional(),
  })
  .refine((value) => value.enabled !== undefined || value.comment !== undefined, {
    message: 'Нужно передать enabled или comment',
  });

export type FeatureFlagPatchBody = z.infer<typeof featureFlagPatchSchema>;

/** Баннер: текст ≤ 300 символов, период обязателен, конец — позже начала. */
export const bannerSchema = z
  .object({
    text: z.string().trim().min(1).max(300),
    level: z.enum(BANNER_LEVELS).default('info'),
    startsAt: isoDate,
    endsAt: isoDate.nullable().default(null),
  })
  .refine(
    (value) => value.endsAt === null || Date.parse(value.endsAt) > Date.parse(value.startsAt),
    { message: 'Окончание баннера должно быть позже начала' },
  );

export type BannerBody = z.infer<typeof bannerSchema>;

/** Окно обслуживания: сообщение ≤ 300, конец строго позже начала. */
export const maintenanceWindowSchema = z
  .object({
    startsAt: isoDate,
    endsAt: isoDate,
    message: z.string().trim().min(1).max(300),
  })
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
    message: 'Окончание обслуживания должно быть позже начала',
  });

export type MaintenanceWindowBody = z.infer<typeof maintenanceWindowSchema>;
