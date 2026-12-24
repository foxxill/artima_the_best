/** Строка выдачи поиска: все поля читаются из `search.ProductSearchDoc`. */
export interface SearchRow {
  readonly productId: string;
  readonly shopId: string;
  readonly title: string;
  readonly slug: string;
  readonly priceFromMinor: number;
  /** `card`-URL из `ProductSearchDoc.imageCardUrls`. */
  readonly imageUrls: readonly string[];
  readonly imageThumbUrls: readonly string[];
  readonly publishedAt: Date | null;
  /** Косинус для векторной выдачи, `ts_rank_cd` для FTS. */
  readonly score: number;
}

/** Фильтры, общие для всех видов выдачи (MVP §7.5). */
export interface SearchFilters {
  /** Только витринные мастерские: id отдаёт `shops`, `search` не читает его таблицу. */
  readonly shopIds: readonly string[];
  readonly categoryPath?: string;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock: boolean;
  readonly limit: number;
}

export interface VectorSearchInput extends SearchFilters {
  readonly vector: readonly number[];
  readonly model: string;
}

export interface TextSearchInput extends SearchFilters {
  readonly query: string;
  /**
   * Модель, для которой нужны только товары без вектора: такие строки
   * добавляются к векторной выдаче, чтобы новый товар находился до обработки воркером.
   */
  readonly withoutEmbeddingModel?: string;
}

export interface SimilarSearchInput extends SearchFilters {
  readonly productId: string;
  readonly model: string;
  /** Косинусная близость: `1 - (embedding <=> source) >= threshold`. */
  readonly threshold: number;
}

/** Элемент публичной выдачи: совместим с `ProductListItem` каталога + `score`. */
export interface SearchItem {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly shopId: string;
  readonly shopSlug: string;
  readonly shopName: string;
  readonly priceFromMinor: number;
  readonly imageUrls: readonly string[];
  readonly imageThumbUrls: readonly string[];
  readonly publishedAt: Date | null;
  readonly score: number;
}

export interface SearchResult {
  readonly items: readonly SearchItem[];
  /** `true` — вектор запроса недоступен, выдача построена по словам (MVP §7.5). */
  readonly degraded: boolean;
}

export interface SimilarResult {
  readonly items: readonly SearchItem[];
}
