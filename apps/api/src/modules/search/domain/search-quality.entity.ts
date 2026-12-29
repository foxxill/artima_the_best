import type { SearchIntent } from './search-intent.js';
import type {
  SearchQualityBrandShare,
  SearchQualityReasonShare,
  SearchQualityTopQuery,
} from './search-quality.js';

/** Оценка выдачи покупателем (`AI-F10`, этап 5.3). */
export type SearchFeedbackVerdict = 'USEFUL' | 'NOT_RELEVANT';

/** Обратная связь по выдаче: «полезно / не то» + причина. */
export interface SaveSearchFeedbackInput {
  readonly queryId?: string;
  readonly userId?: string;
  readonly query: string;
  readonly verdict: SearchFeedbackVerdict;
  readonly reason?: string;
  readonly productId?: string;
}

/** Сырые счётчики периода для метрик `ADM-33` (этап 5.3). */
export interface SearchQualityRawMetrics {
  readonly queries: number;
  readonly zeroResultQueries: number;
  readonly feedbackUseful: number;
  readonly feedbackNotRelevant: number;
  readonly topReasons: readonly SearchQualityReasonShare[];
  readonly topQueries: readonly SearchQualityTopQuery[];
  readonly impressionsByShop: readonly { readonly shopId: string; readonly impressions: number }[];
}

/** Срез качества поиска (`ai.SearchQualitySnapshot`, этап 5.3). */
export interface SearchQualitySnapshotInput {
  readonly periodStart: Date;
  readonly periodEnd: Date;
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
}

export interface SearchQualitySnapshotRecord extends SearchQualitySnapshotInput {
  readonly id: string;
  readonly createdAt: Date;
}

/** Запись golden set (`ai.SearchGoldenQuery`, этап 5.3): запрос и разметка. */
export interface GoldenQueryRecord {
  readonly id: string;
  readonly query: string;
  readonly expectedIds: readonly string[];
  readonly note: string | null;
  readonly isActive: boolean;
  readonly updatedAt: Date;
}

export interface GoldenQueryInput {
  readonly query: string;
  readonly expectedIds: readonly string[];
  readonly note?: string;
  readonly isActive?: boolean;
}

/** Словарь синонимов глазами админки (`ST-17`, этап 5.3): с неактивными записями. */
export interface AdminSynonymRecord {
  readonly term: string;
  readonly canonical: string;
  readonly kind: 'SYNONYM' | 'TRANSLIT' | 'TYPO';
  readonly isActive: boolean;
}

export interface SynonymInput {
  readonly term: string;
  readonly canonical: string;
  readonly kind?: 'SYNONYM' | 'TRANSLIT' | 'TYPO';
  readonly isActive?: boolean;
}

/** Запрос из истории AI пользователя (`ACC-22`, этап 5.4). */
export interface AiHistoryQueryRecord {
  readonly id: string;
  readonly raw: string;
  readonly normalized: string;
  readonly intent: SearchIntent;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

/** Референс из истории AI пользователя (`ACC-22`, этап 5.4): без вектора. */
export interface AiHistoryImageRecord {
  readonly id: string;
  readonly mediaId: string;
  readonly features: readonly { readonly code: string; readonly name: string; readonly value: string }[];
  readonly status: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

/** Элемент истории AI: текстовый запрос или референс визуального поиска. */
export interface AiHistoryItem {
  readonly id: string;
  readonly kind: 'QUERY' | 'IMAGE';
  readonly createdAt: Date;
  /** Текстовый запрос (`kind = QUERY`). */
  readonly query?: string;
  readonly normalized?: string;
  readonly intent?: SearchIntent;
  /** Референс (`kind = IMAGE`): признаки кадра и срок хранения. */
  readonly refId?: string;
  readonly features?: readonly { readonly code: string; readonly name: string; readonly value: string }[];
  readonly expiresAt?: Date;
}

/** История AI пользователя (`GET /api/me/ai-history`, этап 5.4). */
export interface AiHistoryView {
  readonly items: readonly AiHistoryItem[];
  /** Согласие на обучение моделей (`ACC-20`): по умолчанию выключено. */
  readonly aiTrainingOptIn: boolean;
  readonly retentionDays: { readonly queries: number; readonly images: number };
}
