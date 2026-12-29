export interface SearchItem {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly shopId: string;
  readonly shopSlug: string;
  readonly shopName: string;
  readonly priceFromMinor: number;
  readonly imageUrls: readonly string[];
  /** Документ публикуется вместе с товаром, но тип честно допускает `null`. */
  readonly publishedAt: string | null;
  /** RRF-оценка гибридной выдачи (этап 5.1). */
  readonly score: number;
}

export type SearchChipKind = 'CATEGORY' | 'ATTRIBUTE' | 'PRICE';

export interface SearchChipValue {
  readonly slug: string;
  readonly value: string;
}

/** Чип разобранного запроса (`AI-F04`, этап 5.1): пользователь видит и может снять. */
export interface SearchChip {
  readonly kind: SearchChipKind;
  readonly code: string;
  readonly name: string;
  readonly values: readonly SearchChipValue[];
  readonly confidence: number;
}

export type SearchIntent = 'PRODUCT' | 'BRAND' | 'MATERIAL' | 'GIFT' | 'INFO';

export interface SearchMeta {
  readonly raw: string;
  readonly normalized: string;
  readonly intent: SearchIntent;
  readonly confidence: number;
  readonly chips: readonly SearchChip[];
}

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

/** Секции выдачи (`AI-F21`, этап 5.1): бренды, подборки и материалы рядом с товарами. */
export interface SearchSections {
  readonly brands: readonly SearchBrandSectionItem[];
  readonly collections: readonly SearchCollectionSectionItem[];
  readonly materials: readonly SearchMaterialSectionItem[];
}

export interface SearchResponse {
  readonly items: readonly SearchItem[];
  /** `true` — AI недоступен, выдача построена по словам. */
  readonly degraded: boolean;
  readonly meta: SearchMeta;
  readonly sections: SearchSections;
  /** Сохранённый разбор запроса: на него ссылается обратная связь (этап 5.3). */
  readonly queryId: string | null;
}

export interface SimilarResponse {
  readonly items: readonly SearchItem[];
}

/** Признак изображения (`AI-03`, этап 5.2): показывается чипом «предположительно». */
export interface ImageFeature {
  readonly code: string;
  readonly name: string;
  readonly value: string;
  readonly slug: string;
  readonly confidence: number;
}

/** Ответ визуального поиска (`AI-F05`, этап 5.2). */
export interface VisualSearchResponse {
  readonly refId: string;
  readonly status: 'PENDING' | 'READY' | 'REJECTED' | 'DELETED';
  readonly features: readonly ImageFeature[];
  readonly items: readonly SearchItem[];
  /** `true` — вектор недоступен, выдача построена по словам. */
  readonly degraded: boolean;
  readonly expiresAt: string;
}

/** Подсказки строки поиска (`AI-F02`, этап 5.1). */
export interface SearchSuggestResponse {
  readonly queries: readonly string[];
  readonly categories: readonly { readonly slug: string; readonly name: string }[];
  readonly brands: readonly { readonly slug: string; readonly name: string }[];
  readonly materials: readonly {
    readonly code: string;
    readonly slug: string;
    readonly value: string;
  }[];
}

/** Оценка выдачи покупателем (`AI-F10`, этап 5.3). */
export type SearchFeedbackVerdict = 'USEFUL' | 'NOT_RELEVANT';

export interface SearchFeedbackInput {
  readonly queryId?: string;
  readonly query: string;
  readonly verdict: SearchFeedbackVerdict;
  readonly reason?: string;
  readonly productId?: string;
}

/** Распределение показов по брендам (`ADM-33`, этап 5.3). */
export interface SearchQualityBrandShare {
  readonly shopId: string;
  readonly impressions: number;
  readonly share: number;
  readonly isNewBrand: boolean;
}

export interface SearchQualityTopQuery {
  readonly query: string;
  readonly count: number;
  readonly zeroResult: number;
}

export interface SearchQualityReasonShare {
  readonly reason: string;
  readonly count: number;
}

/** Метрики качества поиска за период (`ADM-33`, PRODUCT_MAP §6.5, этап 5.3). */
export interface SearchQualityMetrics {
  readonly queries: number;
  readonly zeroResultQueries: number;
  readonly zeroResultRate: number;
  readonly feedbackTotal: number;
  readonly feedbackUseful: number;
  readonly feedbackNotRelevant: number;
  readonly notRelevantRate: number;
  readonly impressions: number;
  readonly newBrandShare: number;
  readonly concentration: number;
  readonly brands: readonly SearchQualityBrandShare[];
  readonly topQueries: readonly SearchQualityTopQuery[];
  readonly topReasons: readonly SearchQualityReasonShare[];
}

/** Срез качества за период (`ai.SearchQualitySnapshot`, этап 5.3). */
export interface SearchQualitySnapshot {
  readonly id: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly queries: number;
  readonly zeroResultQueries: number;
  readonly zeroResultRate: number;
  readonly feedbackTotal: number;
  readonly feedbackNotRelevant: number;
  readonly notRelevantRate: number;
  readonly impressions: number;
  readonly newBrandShare: number;
  readonly concentration: number;
  readonly ndcg: number | null;
  readonly brands: readonly SearchQualityBrandShare[];
  readonly topQueries: readonly SearchQualityTopQuery[];
  readonly createdAt: string;
}

/** Ответ консоли качества (`GET /api/admin/search-quality`, этап 5.3). */
export interface SearchQualityView {
  readonly period: { readonly from: string; readonly to: string; readonly days: number };
  readonly metrics: SearchQualityMetrics;
  readonly snapshot: SearchQualitySnapshot | null;
  readonly goldenSet: {
    readonly total: number;
    readonly active: number;
    readonly threshold: number;
    readonly lastNdcg: number | null;
  };
}

/** Запись golden set (`AI-A04`, этап 5.3). */
export interface GoldenQuery {
  readonly id: string;
  readonly query: string;
  readonly expectedIds: readonly string[];
  readonly note: string | null;
  readonly isActive: boolean;
  readonly updatedAt: string;
}

export interface GoldenQueryInput {
  readonly query: string;
  readonly expectedIds: readonly string[];
  readonly note?: string;
  readonly isActive?: boolean;
}

/** Запись словаря синонимов (`ST-17`, этап 5.3). */
export interface SearchSynonym {
  readonly term: string;
  readonly canonical: string;
  readonly kind: 'SYNONYM' | 'TRANSLIT' | 'TYPO';
  readonly isActive: boolean;
}

export interface SearchSynonymInput {
  readonly term: string;
  readonly canonical: string;
  readonly kind?: 'SYNONYM' | 'TRANSLIT' | 'TYPO';
  readonly isActive?: boolean;
}
