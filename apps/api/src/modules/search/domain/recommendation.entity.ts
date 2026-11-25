import type { SearchItem } from './search-result.entity.js';

/** Сигнал интереса (MVP §7.6). Вес задаётся при отборе, не при записи. */
export type InteractionKind = 'VIEW' | 'CART' | 'ORDER';

export interface RecordInteractionsInput {
  readonly userId: string;
  readonly productIds: readonly string[];
  readonly kind: InteractionKind;
}

export interface TasteRecommendationsInput {
  readonly userId: string;
  readonly model: string;
  /** Только витринные мастерские: id отдаёт `shops`, `search` не читает его таблицу. */
  readonly shopIds: readonly string[];
  readonly limit: number;
}

export interface PopularRecommendationsInput {
  readonly userId: string;
  readonly shopIds: readonly string[];
  readonly limit: number;
}

export interface RecommendationResult {
  readonly items: readonly SearchItem[];
  /**
   * `true` — история/векторы недоступны, показано популярное (MVP §7.7).
   * Ошибка записи сигнала на это поле не влияет.
   */
  readonly degraded: boolean;
}