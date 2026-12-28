import { describe, expect, it, vi } from 'vitest';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import type { SearchRow } from '../domain/search-result.entity.js';
import type { SearchRepository } from '../domain/search.repository.js';
import { RecommendationService } from './recommendation.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function shop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUserId: 'owner-1',
    slug: 'anna-shop',
    name: 'Мастерская Анны',
    description: null,
    city: null,
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
    status: 'ACTIVE',
    isHidden: false,
    approvedAt: null,
    vacationFrom: null,
    vacationTo: null,
    vacationMode: null,
    vacationMessage: null,
    closeRequestedAt: null,
    closedAt: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function row(overrides: Partial<SearchRow> = {}): SearchRow {
  return {
    productId: 'p1',
    shopId: 'shop-1',
    title: 'Плед из мериноса',
    slug: 'pled-merinos',
    priceFromMinor: 450_000,
    imageUrls: ['https://media.test/pled.webp'],
    imageThumbUrls: ['https://media.test/pled-thumb.webp'],
    publishedAt: NOW,
    score: 0.91,
    ...overrides,
  };
}

function setup(
  options: {
    taste?: SearchRow[];
    popular?: SearchRow[];
    tasteError?: Error;
    shops?: Shop[];
    activeShopIds?: string[];
    recordError?: Error;
  } = {},
) {
  const repository = {
    findTasteRecommendations: vi.fn(async () => {
      if (options.tasteError) {
        throw options.tasteError;
      }
      return options.taste ?? [];
    }),
    findPopularRecommendations: vi.fn(async () => options.popular ?? []),
    recordInteractions: vi.fn(async () => {
      if (options.recordError) {
        throw options.recordError;
      }
    }),
  };
  const provider = { model: 'fake-model', dimensions: 3 };
  const shops = {
    listActiveShopIds: vi.fn(async () => options.activeShopIds ?? ['shop-1']),
    getShopsByIds: vi.fn(async () => options.shops ?? [shop()]),
  };

  const service = new RecommendationService(
    repository as unknown as SearchRepository,
    provider as unknown as EmbeddingProvider,
    shops as unknown as ShopsService,
  );

  return { service, repository, shops };
}

describe('RecommendationService', () => {
  it('вкусовая выдача: запрашивает модель и отдаёт degraded: false', async () => {
    const { service, repository } = setup({ taste: [row()] });

    const result = await service.getRecommendations('u1');

    expect(repository.findTasteRecommendations).toHaveBeenCalledWith({
      userId: 'u1',
      model: 'fake-model',
      shopIds: ['shop-1'],
      limit: 12,
    });
    expect(repository.findPopularRecommendations).not.toHaveBeenCalled();
    expect(result.degraded).toBe(false);
    expect(result.items).toEqual([
      expect.objectContaining({ id: 'p1', shopSlug: 'anna-shop', score: 0.91 }),
    ]);
  });

  it('нет истории или векторов — популярное и degraded: true', async () => {
    const { service, repository } = setup({
      taste: [],
      popular: [row({ productId: 'p2', slug: 'pled-b', score: 0 })],
    });

    const result = await service.getRecommendations('u1');

    expect(repository.findPopularRecommendations).toHaveBeenCalledWith({
      userId: 'u1',
      shopIds: ['shop-1'],
      limit: 12,
    });
    expect(result.degraded).toBe(true);
    expect(result.items.map((item) => item.id)).toEqual(['p2']);
  });

  it('сбой вкусового запроса не роняет рекомендации', async () => {
    const { service } = setup({
      tasteError: new Error('SQL_DOWN'),
      popular: [row({ productId: 'p3', score: 0 })],
    });

    const result = await service.getRecommendations('u1');

    expect(result.degraded).toBe(true);
    expect(result.items.map((item) => item.id)).toEqual(['p3']);
  });

  it('скрытая мастерская выкидывается; если ничего не осталось — популярное', async () => {
    const { service } = setup({
      taste: [row({ shopId: 'hidden-shop' })],
      popular: [row({ productId: 'p4', score: 0 })],
      shops: [
        shop(),
        shop({ id: 'hidden-shop', slug: 'hidden', isHidden: true }),
      ],
    });

    const result = await service.getRecommendations('u1');

    expect(result.degraded).toBe(true);
    expect(result.items.map((item) => item.id)).toEqual(['p4']);
  });

  it('без витринных мастерских не ходит в репозиторий', async () => {
    const { service, repository } = setup({ activeShopIds: [] });

    const result = await service.getRecommendations('u1');

    expect(result).toEqual({ items: [], degraded: true });
    expect(repository.findTasteRecommendations).not.toHaveBeenCalled();
    expect(repository.findPopularRecommendations).not.toHaveBeenCalled();
  });

  it('recordInteractions дедуплицирует товары и не бросает ошибку записи', async () => {
    const { service, repository } = setup({ recordError: new Error('WRITE_FAILED') });

    await expect(
      service.recordInteractions('u1', ['p1', 'p1', '', 'p2'], 'CART'),
    ).resolves.toBeUndefined();

    expect(repository.recordInteractions).toHaveBeenCalledWith({
      userId: 'u1',
      productIds: ['p1', 'p2'],
      kind: 'CART',
    });
  });
});