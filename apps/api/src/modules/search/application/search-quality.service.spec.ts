import { describe, expect, it, vi } from 'vitest';
import type { PlatformSettingsService } from '../../platform/index.js';
import type { BrandDirectoryService } from '../../shops/index.js';
import type { GoldenQueryRecord, SearchQualitySnapshotRecord } from '../domain/search-quality.entity.js';
import type { SearchRepository } from '../domain/search.repository.js';
import { SearchQualityService } from './search-quality.service.js';
import type { SearchService } from './search.service.js';

const NOW = new Date('2026-12-29T10:00:00.000Z');

function snapshot(overrides: Partial<SearchQualitySnapshotRecord> = {}): SearchQualitySnapshotRecord {
  return {
    id: 'snap-1',
    periodStart: new Date('2026-11-29T10:00:00.000Z'),
    periodEnd: NOW,
    queries: 10,
    zeroResultQueries: 1,
    zeroResultRate: 0.1,
    feedbackTotal: 4,
    feedbackNotRelevant: 1,
    notRelevantRate: 0.25,
    impressions: 40,
    newBrandShare: 0.25,
    concentration: 0.5,
    ndcg: 0.8,
    brands: [],
    topQueries: [],
    createdAt: NOW,
    ...overrides,
  };
}

function golden(overrides: Partial<GoldenQueryRecord> = {}): GoldenQueryRecord {
  return {
    id: 'g1',
    query: 'плед',
    expectedIds: ['p1', 'p2'],
    note: null,
    isActive: true,
    updatedAt: NOW,
    ...overrides,
  };
}

function setup(
  options: {
    golden?: GoldenQueryRecord[];
    snapshot?: SearchQualitySnapshotRecord | null;
    searchItems?: string[];
  } = {},
) {
  const repository = {
    findSearchQualityMetrics: vi.fn(async () => ({
      queries: 10,
      zeroResultQueries: 1,
      feedbackUseful: 3,
      feedbackNotRelevant: 1,
      topReasons: [{ reason: 'не тот цвет', count: 1 }],
      topQueries: [{ query: 'плед', count: 4, zeroResult: 0 }],
      impressionsByShop: [
        { shopId: 'old', impressions: 30 },
        { shopId: 'new', impressions: 10 },
      ],
    })),
    findLatestQualitySnapshot: vi.fn(async () => options.snapshot ?? null),
    findGoldenQueries: vi.fn(async (activeOnly?: boolean) =>
      (options.golden ?? []).filter((entry) => !activeOnly || entry.isActive),
    ),
    saveQualitySnapshot: vi.fn(async (input: unknown) =>
      snapshot(input as Partial<SearchQualitySnapshotRecord>),
    ),
    saveSearchFeedback: vi.fn(async () => 'feedback-1'),
    findAllSynonyms: vi.fn(async () => [
      { term: 'кружка', canonical: 'чашка', kind: 'SYNONYM' as const, isActive: true },
    ]),
    upsertSynonyms: vi.fn(async (items: readonly unknown[]) => items),
    upsertGoldenQueries: vi.fn(async (items: readonly unknown[]) => items),
  };
  const searchService = {
    searchProducts: vi.fn(async () => ({
      items: (options.searchItems ?? ['p1', 'p2']).map((id) => ({ id })),
    })),
  };
  const brands = { listNewBrandIds: vi.fn(async () => ['new']) };
  const settings = { getNumber: vi.fn(async () => 0.7) };

  const service = new SearchQualityService(
    repository as unknown as SearchRepository,
    searchService as unknown as SearchService,
    brands as unknown as BrandDirectoryService,
    settings as unknown as PlatformSettingsService,
  );
  return { service, repository, searchService, brands, settings };
}

describe('SearchQualityService.getQuality', () => {
  it('считает метрики периода: zero-result, «не то», новые бренды, концентрация', async () => {
    const { service } = setup({ snapshot: snapshot(), golden: [golden()] });

    const view = await service.getQuality(30);

    expect(view.metrics.queries).toBe(10);
    expect(view.metrics.zeroResultRate).toBeCloseTo(0.1, 6);
    expect(view.metrics.feedbackTotal).toBe(4);
    expect(view.metrics.notRelevantRate).toBeCloseTo(0.25, 6);
    expect(view.metrics.impressions).toBe(40);
    expect(view.metrics.newBrandShare).toBeCloseTo(0.25, 6);
    expect(view.metrics.brands.map((brand) => brand.shopId)).toEqual(['old', 'new']);
    expect(view.metrics.topQueries).toEqual([{ query: 'плед', count: 4, zeroResult: 0 }]);
    expect(view.metrics.topReasons).toEqual([{ reason: 'не тот цвет', count: 1 }]);
    expect(view.goldenSet).toEqual({ total: 1, active: 1, threshold: 0.7, lastNdcg: 0.8 });
    expect(view.snapshot?.id).toBe('snap-1');
  });

  it('окно метрик ограничено 90 днями', async () => {
    const { service } = setup();

    const view = await service.getQuality(500);

    expect(view.period.days).toBe(90);
  });
});

describe('SearchQualityService.createSnapshot', () => {
  it('считает NDCG@10 по golden set без записи запросов', async () => {
    const { service, repository, searchService } = setup({
      golden: [golden(), golden({ id: 'g2', query: 'ваза', expectedIds: ['p9'] })],
      searchItems: ['p1', 'p2'],
    });

    const saved = await service.createSnapshot(30);

    expect(searchService.searchProducts).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'плед' }),
      { record: false },
    );
    expect(repository.saveQualitySnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ ndcg: expect.any(Number), queries: 10 }),
    );
    expect(saved.ndcg).toBeGreaterThan(0);
  });

  it('без размеченного golden set NDCG — null', async () => {
    const { service, repository } = setup({ golden: [golden({ expectedIds: [] })] });

    await service.createSnapshot(30);

    expect(repository.saveQualitySnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ ndcg: null }),
    );
  });
});

describe('SearchQualityService.submitFeedback', () => {
  it('сохраняет оценку с владельцем, если он вошёл', async () => {
    const { service, repository } = setup();

    const result = await service.submitFeedback(
      { query: 'плед', verdict: 'NOT_RELEVANT', reason: 'не тот цвет' },
      'u1',
    );

    expect(result).toEqual({ id: 'feedback-1' });
    expect(repository.saveSearchFeedback).toHaveBeenCalledWith({
      query: 'плед',
      verdict: 'NOT_RELEVANT',
      reason: 'не тот цвет',
      userId: 'u1',
    });
  });
});

describe('SearchQualityService.updateSynonyms', () => {
  it('нормализует термины и канонические значения', async () => {
    const { service, repository } = setup();

    await service.updateSynonyms([{ term: 'Кружка', canonical: 'ЧАШКА' }]);

    expect(repository.upsertSynonyms).toHaveBeenCalledWith([
      { term: 'кружка', canonical: 'чашка' },
    ]);
  });

  it('пустой термин — 422 VALIDATION_ERROR', async () => {
    const { service } = setup();

    await expect(service.updateSynonyms([{ term: '  ', canonical: 'чашка' }])).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      httpStatus: 422,
    });
  });
});

describe('SearchQualityService.updateGolden', () => {
  it('убирает дубли и пустые id, пустой запрос — 422', async () => {
    const { service, repository } = setup();

    await service.updateGolden([{ query: ' плед ', expectedIds: ['p1', 'p1', ' '] }]);
    expect(repository.upsertGoldenQueries).toHaveBeenCalledWith([
      { query: 'плед', expectedIds: ['p1'] },
    ]);

    await expect(service.updateGolden([{ query: ' ', expectedIds: [] }])).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });
});
