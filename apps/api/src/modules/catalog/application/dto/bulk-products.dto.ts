import { z } from 'zod';

/** Сколько товаров обновляет одна пачка: больше — лучше второй запрос, а не таймаут. */
export const BULK_PRODUCTS_LIMIT = 50;

const leadTimeDays = z.number().int().min(0).max(60).nullable();

const bulkPatchSchema = z.object({
  isHidden: z.boolean().optional(),
  /** Срок по умолчанию для вариантов без своего срока; `null` — не указан. */
  leadTimeDays: leadTimeDays.optional(),
  categoryId: z.uuid().optional(),
});

export const bulkProductsSchema = z
  .object({
    productIds: z.array(z.uuid()).min(1).max(BULK_PRODUCTS_LIMIT),
    patch: bulkPatchSchema.optional(),
    action: z.enum(['publish', 'unpublish', 'archive']).optional(),
  })
  .superRefine((value, context) => {
    const hasPatch = value.patch !== undefined;
    const hasAction = value.action !== undefined;
    if (hasPatch === hasAction) {
      context.addIssue({
        code: 'custom',
        path: ['patch'],
        message: 'Нужно ровно одно из полей: patch или action',
      });
      return;
    }
    if (hasPatch && Object.keys(value.patch ?? {}).length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['patch'],
        message: 'В patch нет ни одного поля',
      });
    }
  });

export type BulkProductsBody = z.infer<typeof bulkProductsSchema>;
