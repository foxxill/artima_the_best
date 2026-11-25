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
  /** Косинус для векторной выдачи, `ts_rank_cd` для FTS. */
  readonly score: number;
}

export interface SearchResponse {
  readonly items: readonly SearchItem[];
  /** `true` — AI недоступен, выдача построена по словам. */
  readonly degraded: boolean;
}

export interface SimilarResponse {
  readonly items: readonly SearchItem[];
}
