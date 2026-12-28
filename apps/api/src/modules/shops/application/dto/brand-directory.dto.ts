import { z } from 'zod';

/** Фильтры директории брендов (`GET /api/brands`, `CAT-15`, этап 4.5). */
export const brandDirectoryQuerySchema = z.object({
  /** Категория, в которой у бренда есть опубликованные товары. */
  category: z.string().trim().min(1).max(80).optional(),
  /** Город бренда: сравнение без учёта регистра. */
  city: z.string().trim().min(1).max(120).optional(),
  /** Только «новые бренды» — допущенные за 90 дней (`CAT-14`). */
  new: z.enum(['true', 'false']).default('false'),
  /** Поиск по названию, специализации и городу (`CAT-15`). */
  q: z.string().trim().max(120).optional(),
});

export type BrandDirectoryQueryBody = z.infer<typeof brandDirectoryQuerySchema>;
