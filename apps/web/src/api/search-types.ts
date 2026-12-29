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
