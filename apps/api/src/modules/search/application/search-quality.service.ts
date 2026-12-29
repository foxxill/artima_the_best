import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { PlatformSettingsService } from '../../platform/index.js';
import { BrandDirectoryService } from '../../shops/index.js';
import { averageNdcg } from '../domain/ndcg.js';
import { normalizeQuery } from '../domain/query-normalization.js';
import type {
  AdminSynonymRecord,
  GoldenQueryInput,
  GoldenQueryRecord,
  SaveSearchFeedbackInput,
  SearchQualitySnapshotRecord,
  SynonymInput,
} from '../domain/search-quality.entity.js';
import {
  buildBrandShares,
  concentrationShare,
  newBrandShare,
  share,
  type SearchQualityMetrics,
} from '../domain/search-quality.js';
import { SearchRepository } from '../domain/search.repository.js';
import { SearchService } from './search.service.js';

/** Порог `NDCG@10` на golden set (`AI-A04`, §6.5): ниже — сигнал пересмотра ранжирования. */
export const NDCG_THRESHOLD_KEY = 'search_ndcg_threshold';
export const DEFAULT_NDCG_THRESHOLD = 0.7;
/** Окно метрик по умолчанию и максимум: срезы считаются за месяц. */
export const QUALITY_DEFAULT_DAYS = 30;
export const QUALITY_MAX_DAYS = 90;
/** Сколько товаров берётся из выдачи при оценке `NDCG@10`. */
const NDCG_SEARCH_LIMIT = 24;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Консоль качества поиска (`ADM-33`, `AI-A04`, этап 5.3). */
export interface SearchQualityView {
  readonly period: { readonly from: Date; readonly to: Date; readonly days: number };
  readonly metrics: SearchQualityMetrics;
  readonly snapshot: SearchQualitySnapshotRecord | null;
  readonly goldenSet: {
    readonly total: number;
    readonly active: number;
    readonly threshold: number;
    readonly lastNdcg: number | null;
  };
}

/**
 * Качество поиска (`ADM-33`, `AI-A04`, PRODUCT_MAP §6.5, этап 5.3): обратная связь
 * «полезно / не то» (`AI-F10`), метрики периода (zero-result rate, доля «не то»,
 * распределение показов, доля новых брендов, концентрация), срезы для сравнения версий
 * ранжирования, golden set с `NDCG@10` и словарь синонимов (`ST-17`).
 */
@Injectable()
export class SearchQualityService {
  constructor(
    private readonly search: SearchRepository,
    private readonly searchService: SearchService,
    private readonly brands: BrandDirectoryService,
    private readonly settings: PlatformSettingsService,
  ) {}

  /** `POST /api/search/feedback`: «полезно / не то» + причина (`AI-F10`). */
  async submitFeedback(
    input: Omit<SaveSearchFeedbackInput, 'userId'>,
    userId?: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.search.saveSearchFeedback({
      ...input,
      ...(userId !== undefined ? { userId } : {}),
    });
    return { id };
  }

  /** `GET /api/admin/search-quality`: живые метрики периода, последний срез и golden set. */
  async getQuality(days: number = QUALITY_DEFAULT_DAYS): Promise<SearchQualityView> {
    const window = clampDays(days);
    const to = new Date();
    const from = new Date(to.getTime() - window * DAY_MS);
    const [metrics, snapshot, golden, threshold] = await Promise.all([
      this.computeMetrics(from, to),
      this.search.findLatestQualitySnapshot(),
      this.search.findGoldenQueries(),
      this.ndcgThreshold(),
    ]);
    return {
      period: { from, to, days: window },
      metrics,
      snapshot,
      goldenSet: {
        total: golden.length,
        active: golden.filter((entry) => entry.isActive).length,
        threshold,
        lastNdcg: snapshot?.ndcg ?? null,
      },
    };
  }

  /**
   * `POST /api/admin/search-quality/snapshots`: срез периода с `NDCG@10` на golden set.
   * Оценка идёт без записи запросов (`record: false`), чтобы не портить метрики.
   */
  async createSnapshot(days: number = QUALITY_DEFAULT_DAYS): Promise<SearchQualitySnapshotRecord> {
    const window = clampDays(days);
    const to = new Date();
    const from = new Date(to.getTime() - window * DAY_MS);
    const metrics = await this.computeMetrics(from, to);
    const ndcg = await this.evaluateGoldenSet();
    return this.search.saveQualitySnapshot({
      periodStart: from,
      periodEnd: to,
      queries: metrics.queries,
      zeroResultQueries: metrics.zeroResultQueries,
      zeroResultRate: metrics.zeroResultRate,
      feedbackTotal: metrics.feedbackTotal,
      feedbackNotRelevant: metrics.feedbackNotRelevant,
      notRelevantRate: metrics.notRelevantRate,
      impressions: metrics.impressions,
      newBrandShare: metrics.newBrandShare,
      concentration: metrics.concentration,
      ndcg,
      brands: metrics.brands,
      topQueries: metrics.topQueries,
    });
  }

  /** Словарь синонимов глазами админки (`ST-17`): включая неактивные записи. */
  listSynonyms(): Promise<AdminSynonymRecord[]> {
    return this.search.findAllSynonyms();
  }

  /**
   * `PUT /api/admin/search-quality/synonyms`: термины и канонические значения
   * нормализуются (нижний регистр, `ё` → `е`) — так же, как их читает поиск.
   */
  async updateSynonyms(items: readonly SynonymInput[]): Promise<AdminSynonymRecord[]> {
    const normalized: SynonymInput[] = [];
    const problems: { term: string; reason: string }[] = [];
    for (const item of items) {
      const term = normalizeQuery(item.term);
      const canonical = normalizeQuery(item.canonical);
      if (term.length === 0 || canonical.length === 0) {
        problems.push({ term: item.term, reason: 'EMPTY' });
        continue;
      }
      normalized.push({
        term,
        canonical,
        ...(item.kind !== undefined ? { kind: item.kind } : {}),
        ...(item.isActive !== undefined ? { isActive: item.isActive } : {}),
      });
    }
    if (problems.length > 0) {
      throw DomainError.validation('VALIDATION_ERROR', 'Словарь синонимов содержит ошибки', {
        synonyms: problems,
      });
    }
    return this.search.upsertSynonyms(normalized);
  }

  /** Golden set (`AI-A04`): запросы с разметкой релевантных товаров. */
  listGolden(): Promise<GoldenQueryRecord[]> {
    return this.search.findGoldenQueries();
  }

  /** Разметка golden set: запросы добавляются и обновляются по тексту запроса. */
  async updateGolden(items: readonly GoldenQueryInput[]): Promise<GoldenQueryRecord[]> {
    const normalized: GoldenQueryInput[] = [];
    const problems: { query: string; reason: string }[] = [];
    for (const item of items) {
      const query = item.query.trim();
      if (query.length === 0) {
        problems.push({ query: item.query, reason: 'EMPTY' });
        continue;
      }
      normalized.push({
        query,
        expectedIds: [
          ...new Set(item.expectedIds.map((id) => id.trim()).filter((id) => id.length > 0)),
        ],
        ...(item.note !== undefined ? { note: item.note } : {}),
        ...(item.isActive !== undefined ? { isActive: item.isActive } : {}),
      });
    }
    if (problems.length > 0) {
      throw DomainError.validation('VALIDATION_ERROR', 'Golden set содержит ошибки', {
        golden: problems,
      });
    }
    return this.search.upsertGoldenQueries(normalized);
  }

  /** Метрики периода по сырым счётчикам `ai.SearchQuery` и `ai.SearchFeedback`. */
  private async computeMetrics(from: Date, to: Date): Promise<SearchQualityMetrics> {
    const [raw, newBrandIds] = await Promise.all([
      this.search.findSearchQualityMetrics(from, to),
      this.brands.listNewBrandIds(),
    ]);
    const brands = buildBrandShares(
      new Map(raw.impressionsByShop.map((entry) => [entry.shopId, entry.impressions])),
      new Set(newBrandIds),
    );
    const feedbackTotal = raw.feedbackUseful + raw.feedbackNotRelevant;
    return {
      queries: raw.queries,
      zeroResultQueries: raw.zeroResultQueries,
      zeroResultRate: share(raw.zeroResultQueries, raw.queries),
      feedbackTotal,
      feedbackUseful: raw.feedbackUseful,
      feedbackNotRelevant: raw.feedbackNotRelevant,
      notRelevantRate: share(raw.feedbackNotRelevant, feedbackTotal),
      impressions: brands.reduce((sum, brand) => sum + brand.impressions, 0),
      newBrandShare: newBrandShare(brands),
      concentration: concentrationShare(brands.map((brand) => brand.impressions)),
      brands,
      topQueries: raw.topQueries,
      topReasons: raw.topReasons,
    };
  }

  /** `NDCG@10` по активным размеченным запросам golden set; `null` — разметки нет. */
  private async evaluateGoldenSet(): Promise<number | null> {
    const golden = (await this.search.findGoldenQueries(true)).filter(
      (entry) => entry.expectedIds.length > 0,
    );
    if (golden.length === 0) {
      return null;
    }
    const entries: { actualIds: string[]; expectedIds: readonly string[] }[] = [];
    for (const entry of golden) {
      const result = await this.searchService.searchProducts(
        { q: entry.query, inStock: 'false', limit: NDCG_SEARCH_LIMIT, attributes: {} },
        { record: false },
      );
      entries.push({
        actualIds: result.items.map((item) => item.id),
        expectedIds: entry.expectedIds,
      });
    }
    return averageNdcg(entries);
  }

  private async ndcgThreshold(): Promise<number> {
    const value = await this.settings.getNumber(NDCG_THRESHOLD_KEY, DEFAULT_NDCG_THRESHOLD);
    return Math.min(Math.max(value, 0), 1);
  }
}

function clampDays(days: number): number {
  if (!Number.isFinite(days) || days < 1) {
    return QUALITY_DEFAULT_DAYS;
  }
  return Math.min(Math.floor(days), QUALITY_MAX_DAYS);
}
