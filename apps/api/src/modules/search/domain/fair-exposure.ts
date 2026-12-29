/**
 * Fair exposure (`CAT-07`, `AI-F20`, PRODUCT_MAP §6.3, этап 5.3): правила честной
 * экспозиции органической выдачи.
 *
 * - не больше 2 товаров одного бренда подряд и не больше 4 в топ-24;
 * - квота exploration: 15–20 % позиций топ-24 отдаётся новым брендам (одобренным за
 *   90 дней), если они уже прошли порог релевантности — то есть попали в выдачу;
 * - режим наличия не штрафуется: единственные экземпляры и «под заказ» не понижаются
 *   (функция вообще не смотрит на наличие);
 * - продвижение на органику не влияет: платных слотов здесь нет (`CAT-09` — P2);
 * - поиск по названию бренда (`intent = BRAND`) ограничения не применяет.
 *
 * Диверсификация не меняет ранжирование по релевантности: она только освобождает
 * верх выдачи для других брендов, сохраняя относительный порядок остальных товаров.
 */
export const FAIR_EXPOSURE_CONSECUTIVE_LIMIT = 2;
export const FAIR_EXPOSURE_TOP_WINDOW = 24;
export const FAIR_EXPOSURE_BRAND_LIMIT = 4;
/** Нижняя граница квоты 15–20 %: `ceil(0.15 × 24) = 4` позиции (16,7 %). */
export const NEW_BRAND_QUOTA_RATIO = 0.15;

export interface FairExposureOptions {
  /** Бренды, одобренные за последние 90 дней (`PUB-14`, `CAT-14`). */
  readonly newBrandShopIds?: ReadonlySet<string>;
  /** Поиск по названию бренда: ограничения по бренду не применяются. */
  readonly skipBrandCaps?: boolean;
}

export function applyFairExposure<T extends { readonly shopId: string }>(
  rows: readonly T[],
  options: FairExposureOptions = {},
): T[] {
  if (rows.length <= 1) {
    return [...rows];
  }
  const capped = options.skipBrandCaps ? [...rows] : applyBrandCaps(rows);
  const newBrands = options.newBrandShopIds;
  if (options.skipBrandCaps || !newBrands || newBrands.size === 0) {
    return capped;
  }
  return applyNewBrandQuota(capped, newBrands);
}

/**
 * Проход 1: не больше 2 подряд и не больше 4 в топ-24; лишнее уходит в хвост.
 * Ограничения мягкие: если альтернатив в выдаче не осталось, окно добирается
 * отложенными товарами — иначе страница стала бы короче.
 */
function applyBrandCaps<T extends { readonly shopId: string }>(rows: readonly T[]): T[] {
  const head: T[] = [];
  const deferred: T[] = [];
  const placed = new Set<T>();
  const inTop = new Map<string, number>();
  let lastShopId = '';
  let streak = 0;

  for (const row of rows) {
    if (head.length >= FAIR_EXPOSURE_TOP_WINDOW) {
      break;
    }
    const sameStreak = row.shopId === lastShopId ? streak + 1 : 1;
    const brandCount = inTop.get(row.shopId) ?? 0;
    if (sameStreak > FAIR_EXPOSURE_CONSECUTIVE_LIMIT || brandCount >= FAIR_EXPOSURE_BRAND_LIMIT) {
      deferred.push(row);
      continue;
    }
    head.push(row);
    placed.add(row);
    inTop.set(row.shopId, brandCount + 1);
    lastShopId = row.shopId;
    streak = sameStreak;
  }

  // Альтернатив не хватило: окно добирается отложенными в исходном порядке.
  for (const row of deferred) {
    if (head.length >= FAIR_EXPOSURE_TOP_WINDOW) {
      break;
    }
    head.push(row);
    placed.add(row);
  }

  return [...head, ...rows.filter((row) => !placed.has(row))];
}

/**
 * Проход 2: квота новых брендов в топ-24. Кандидаты — только товары, уже прошедшие
 * порог релевантности (они есть в выдаче); вытесняются последние позиции окна,
 * занятые не новыми брендами.
 */
function applyNewBrandQuota<T extends { readonly shopId: string }>(
  rows: readonly T[],
  newBrands: ReadonlySet<string>,
): T[] {
  const window = Math.min(FAIR_EXPOSURE_TOP_WINDOW, rows.length);
  const quota = Math.ceil(NEW_BRAND_QUOTA_RATIO * window);
  const result = [...rows];
  let present = 0;
  for (let index = 0; index < window; index += 1) {
    if (newBrands.has(result[index]!.shopId)) {
      present += 1;
    }
  }
  if (present >= quota) {
    return result;
  }

  let replaceAt = window - 1;
  for (let index = window; index < result.length && present < quota; index += 1) {
    const candidate = result[index]!;
    if (!newBrands.has(candidate.shopId)) {
      continue;
    }
    while (replaceAt >= 0 && newBrands.has(result[replaceAt]!.shopId)) {
      replaceAt -= 1;
    }
    if (replaceAt < 0) {
      break;
    }
    const displaced = result[replaceAt]!;
    result[replaceAt] = candidate;
    result[index] = displaced;
    present += 1;
    replaceAt -= 1;
  }
  return result;
}
