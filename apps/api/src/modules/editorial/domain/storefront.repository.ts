import type {
  CreateStorefrontSlotData,
  StorefrontPlace,
  StorefrontSlot,
} from './storefront.entity.js';

export abstract class StorefrontRepository {
  /** Слоты места по порядку: `HOME` — `categorySlug = null`, `CATEGORY` — по слагу раздела. */
  abstract listByPlace(
    place: StorefrontPlace,
    categorySlug: string | null,
  ): Promise<StorefrontSlot[]>;

  /**
   * Полная замена слотов места в транзакции: старые удаляются, новые пишутся с
   * `position` = индекс массива. Возвращает сохранённые слоты по порядку.
   */
  abstract replacePlace(
    place: StorefrontPlace,
    categorySlug: string | null,
    slots: readonly CreateStorefrontSlotData[],
  ): Promise<StorefrontSlot[]>;
}
