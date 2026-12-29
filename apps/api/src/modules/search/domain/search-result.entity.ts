import type { SearchChip } from './attribute-extraction.js';
import type { SearchIntent } from './search-intent.js';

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
  /** RRF-оценка гибридной выдачи (этап 5.1); у одиночного списка — его ранг. */
  readonly score: number;
}

/** Фильтр по характеристикам (этап 5.1): `AND` между кодами, `OR` внутри кода. */
export interface SearchAttributeFilter {
  readonly code: string;
  readonly values: readonly string[];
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
  /** Значения словаря характеристик (этап 5.1): `attr[<код>]` из запроса и чипов. */
  readonly attributes?: readonly SearchAttributeFilter[];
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

/** Разбор запроса (`AI-F03`/`AI-F04`, этап 5.1): что AI понял и с какой уверенностью. */
export interface SearchMeta {
  readonly raw: string;
  readonly normalized: string;
  readonly intent: SearchIntent;
  readonly confidence: number;
  readonly chips: readonly SearchChip[];
}

/** Бренд в секции выдачи (`AI-F21`): без мини-витрины, только имя и значок проверки. */
export interface SearchBrandSectionItem {
  readonly slug: string;
  readonly name: string;
  readonly city: string | null;
  readonly verified: boolean;
  readonly isNew: boolean;
}

export interface SearchCollectionSectionItem {
  readonly slug: string;
  readonly title: string;
  readonly coverUrl: string | null;
}

export interface SearchMaterialSectionItem {
  readonly code: string;
  readonly slug: string;
  readonly value: string;
  readonly productCount: number;
}

/** Секции выдачи (`AI-F21`, PRODUCT_MAP §6.2): товары — в `items`, остальное здесь. */
export interface SearchSections {
  readonly brands: readonly SearchBrandSectionItem[];
  readonly collections: readonly SearchCollectionSectionItem[];
  readonly materials: readonly SearchMaterialSectionItem[];
}

export interface SearchResult {
  readonly items: readonly SearchItem[];
  /** `true` — вектор запроса недоступен, выдача построена по словам (MVP §7.5). */
  readonly degraded: boolean;
  readonly meta: SearchMeta;
  readonly sections: SearchSections;
  /** Сохранённый разбор запроса (`ai.SearchQuery`): на него ссылается обратная связь (этап 5.3). */
  readonly queryId: string | null;
}

export interface SimilarResult {
  readonly items: readonly SearchItem[];
}

/** Подсказки строки поиска (`AI-F02`, этап 5.1): запросы, категории, бренды, материалы. */
export interface SearchSuggestResult {
  readonly queries: readonly string[];
  readonly categories: readonly { readonly slug: string; readonly name: string }[];
  readonly brands: readonly { readonly slug: string; readonly name: string }[];
  readonly materials: readonly {
    readonly code: string;
    readonly slug: string;
    readonly value: string;
  }[];
}

/** Запись словаря синонимов (`ST-17`): термин → канонический. */
export interface SearchSynonymRecord {
  readonly term: string;
  readonly canonical: string;
  readonly kind: 'SYNONYM' | 'TRANSLIT' | 'TYPO';
}

/** Сохранённый разбор запроса (`ai.SearchQuery`): TTL задаёт вызывающий код. */
export interface SaveSearchQueryInput {
  /** Владелец истории AI (`ACC-22`, этап 5.4); у гостя `null`. */
  readonly userId?: string | null;
  readonly raw: string;
  readonly normalized: string;
  readonly intent: SearchIntent;
  readonly attributes: readonly SearchChip[];
  readonly confidence: number;
  readonly expiresAt: Date;
}
