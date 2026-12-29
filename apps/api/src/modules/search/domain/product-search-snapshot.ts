import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { DocumentVariant } from './document-source.js';

/**
 * Полный снимок товара, который `catalog` отдаёт публичному API `search`.
 * Всё, что нужно витрине и документу, приходит здесь: `search` не читает `catalog.*`.
 */
export interface ProductSearchSnapshot {
  readonly productId: string;
  readonly shopId: string;
  readonly categoryPath: string;
  readonly categoryTitle: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly variants: readonly DocumentVariant[];
  /**
   * Значения словаря характеристик (этап 5.1): код определения → slug'и опций.
   * Нужны фильтру `attr[...]` в поиске: `search` не читает `catalog.ProductAttribute`.
   */
  readonly attributes: Readonly<Record<string, readonly string[]>>;
  readonly priceFromMinor: number;
  readonly inStock: boolean;
  readonly isPublished: boolean;
  readonly isHidden: boolean;
  readonly salesCount: number;
  readonly imageCardUrls: readonly string[];
  readonly imageThumbUrls: readonly string[];
  readonly publishedAt: Date | null;
}

/** Снимок + вычисленный документ: то, что реально пишется в `ProductSearchDoc`. */
export interface ProductSearchProjectionInput extends ProductSearchSnapshot {
  readonly document: string;
  readonly sourceHash: string;
}

export interface ApplyProductSearchOptions {
  /** Нужен ли пересчёт документа/вектора. Цена и остаток модель не трогают. */
  readonly requestEmbedding: boolean;
  /** Для stock-команд, где проекция должна обновиться вместе с остатком. */
  readonly tx?: DbTransaction;
}

export interface CategorySearchSnapshot {
  readonly slug: string;
  readonly path: string;
  readonly name: string;
  /** Скрытая ветка не должна находиться в поиске и не даёт фильтр по категории (этап 1.3). */
  readonly isActive: boolean;
  /** Порядок соседей: витрина использует его в чипах фильтра. */
  readonly position: number;
}
