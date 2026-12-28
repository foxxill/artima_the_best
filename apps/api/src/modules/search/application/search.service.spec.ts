import { describe, expect, it, vi } from 'vitest';
import type { PlatformSettingsService } from '../../platform/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import type { SearchRow } from '../domain/search-result.entity.js';
import type { SearchRepository } from '../domain/search.repository.js';
import { SearchService } from './search.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const shop: Shop = {
  id: 'shop-1',
  ownerUserId: 'u1',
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
};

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
  options: { vector?: number[] | Error; shops?: Shop[]; activeShopIds?: string[] } = {},
) {
  const repository = {
    searchByVector: vi.fn(async () => [row()]),
    searchByText: vi.fn(async () => [
      row({ productId: 'p-plain', slug: 'pled-plain', title: 'Плед без вектора', score: 0.1 }),
    ]),
    findSimilar: vi.fn(async () => [row({ productId: 'p2', slug: 'pled-b' })]),
    findEmbeddingModel: vi.fn(async (): Promise<string | null> => 'fake-model'),
    findCategoryPath: vi.fn(async (): Promise<string | null> => '/dom-i-interier/tekstil/'),
    productExists: vi.fn(async () => true),
  };
  const embed = vi.fn(async () => {
    const vector = options.vector ?? [1, 0, 0];
    if (vector instanceof Error) {
      throw vector;
    }
    return [vector];
  });
  const provider = { model: 'fake-model', dimensions: 3, embed };
  const shops = {
    listActiveShopIds: vi.fn(async () => options.activeShopIds ?? ['shop-1']),
    getShopsByIds: vi.fn(async () => options.shops ?? [shop]),
  };
  const settings = { getNumber: vi.fn(async () => 0.75) };

  const service = new SearchService(
    repository as unknown as SearchRepository,
    provider as unknown as EmbeddingProvider,
    shops as unknown as ShopsService,
    settings as unknown as PlatformSettingsService,
  );

  return { service, repository, provider, shops, settings };
}

describe('SearchService.searchProducts', () => {
  it('пустой запрос — 400, модель не вызывается', async () => {
    const { service, provider } = setup();

    await expect(
      service.searchProducts({ q: '', inStock: 'false', limit: 24 }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 400 });
    expect(provider.embed).not.toHaveBeenCalled();
  });

  it('векторная выдача передаёт фильтры и склеивает данные мастерской', async () => {
    const { service, repository, provider } = setup();

    const result = await service.searchProducts({
      q: 'плед',
      category: 'tekstil',
      minPriceMinor: 100_000,
      maxPriceMinor: 500_000,
      inStock: 'true',
      limit: 12,
    });

    expect(provider.embed).toHaveBeenCalledWith(['плед'], { timeoutMs: 5_000 });
    expect(repository.searchByVector).toHaveBeenCalledWith({
      vector: [1, 0, 0],
      model: 'fake-model',
      shopIds: ['shop-1'],
      categoryPath: '/dom-i-interier/tekstil/',
      minPriceMinor: 100_000,
      maxPriceMinor: 500_000,
      inStock: true,
      limit: 12,
    });
    expect(repository.searchByText).toHaveBeenCalledWith({
      shopIds: ['shop-1'],
      categoryPath: '/dom-i-interier/tekstil/',
      minPriceMinor: 100_000,
      maxPriceMinor: 500_000,
      inStock: true,
      limit: 12,
      query: 'плед',
      withoutEmbeddingModel: 'fake-model',
    });
    expect(result.degraded).toBe(false);
    expect(result.items.map((item) => item.id)).toEqual(['p-plain', 'p1']);
    expect(result.items[1]).toEqual({
      id: 'p1',
      slug: 'pled-merinos',
      title: 'Плед из мериноса',
      shopId: 'shop-1',
      shopSlug: 'anna-shop',
      shopName: 'Мастерская Анны',
      priceFromMinor: 450_000,
      imageUrls: ['https://media.test/pled.webp'],
      imageThumbUrls: ['https://media.test/pled-thumb.webp'],
      publishedAt: NOW,
      score: 0.91,
    });
  });

  it('необработанные товары идут первыми и обрезаются по limit', async () => {
    const { service, repository } = setup();
    repository.searchByVector.mockResolvedValue([
      row({ productId: 'p-vec-1', slug: 'vec-1' }),
      row({ productId: 'p-vec-2', slug: 'vec-2' }),
    ]);

    const result = await service.searchProducts({ q: 'плед', inStock: 'false', limit: 2 });

    expect(result.items.map((item) => item.id)).toEqual(['p-plain', 'p-vec-1']);
  });

  it('неизвестная категория — 404 до вызова модели', async () => {
    const { service, repository, provider } = setup();
    repository.findCategoryPath.mockResolvedValueOnce(null);

    await expect(
      service.searchProducts({ q: 'плед', category: 'nope', inStock: 'false', limit: 24 }),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND', httpStatus: 404 });
    expect(provider.embed).not.toHaveBeenCalled();
  });

  it('сбой провайдера — FTS и degraded: true', async () => {
    const { service, repository } = setup({ vector: new Error('AITUNNEL_DOWN') });

    const result = await service.searchProducts({ q: 'плед', inStock: 'false', limit: 24 });

    expect(repository.searchByVector).not.toHaveBeenCalled();
    expect(repository.searchByText).toHaveBeenCalledWith({
      query: 'плед',
      shopIds: ['shop-1'],
      inStock: false,
      limit: 24,
    });
    expect(result.degraded).toBe(true);
    expect(result.items[0]?.score).toBe(0.1);
  });

  it('неверная размерность вектора тоже деградирует, а не отдаёт мусор', async () => {
    const { service, repository } = setup({ vector: [1, 0] });

    const result = await service.searchProducts({ q: 'плед', inStock: 'false', limit: 24 });

    expect(repository.searchByVector).not.toHaveBeenCalled();
    expect(repository.searchByText).toHaveBeenCalled();
    expect(result.degraded).toBe(true);
  });

  it('скрытая мастерская отфильтровывается после SQL-запроса', async () => {
    const { service } = setup({ shops: [{ ...shop, isHidden: true }] });

    const result = await service.searchProducts({ q: 'плед', inStock: 'false', limit: 24 });

    expect(result.items).toEqual([]);
  });

  it('без витринных мастерских SQL не выполняется', async () => {
    const { service, repository, provider } = setup({ activeShopIds: [] });

    const result = await service.searchProducts({ q: 'плед', inStock: 'false', limit: 24 });

    expect(result).toEqual({ items: [], degraded: false });
    expect(provider.embed).not.toHaveBeenCalled();
    expect(repository.searchByVector).not.toHaveBeenCalled();
  });
});

describe('SearchService.getSimilar', () => {
  it('берёт порог из настроек и не вызывает модель', async () => {
    const { service, repository, provider, settings } = setup();

    const result = await service.getSimilar('p1', 6);

    expect(provider.embed).not.toHaveBeenCalled();
    expect(settings.getNumber).toHaveBeenCalledWith('similar_threshold', 0.55);
    expect(repository.findSimilar).toHaveBeenCalledWith({
      productId: 'p1',
      model: 'fake-model',
      threshold: 0.75,
      shopIds: ['shop-1'],
      inStock: true,
      limit: 6,
    });
    expect(result.items.map((item) => item.id)).toEqual(['p2']);
  });

  it('порог ограничивается диапазоном [0, 1]', async () => {
    const { service, repository, settings } = setup();
    settings.getNumber.mockResolvedValueOnce(5);

    await service.getSimilar('p1', 6);
    expect(repository.findSimilar).toHaveBeenCalledWith(expect.objectContaining({ threshold: 1 }));

    settings.getNumber.mockResolvedValueOnce(-2);
    await service.getSimilar('p1', 6);
    expect(repository.findSimilar).toHaveBeenLastCalledWith(
      expect.objectContaining({ threshold: 0 }),
    );
  });

  it('товар без вектора — пустой список, а не 404', async () => {
    const { service, repository } = setup();
    repository.findEmbeddingModel.mockResolvedValueOnce(null);

    const result = await service.getSimilar('p1', 6);

    expect(result.items).toEqual([]);
    expect(repository.findSimilar).not.toHaveBeenCalled();
  });

  it('неизвестный товар — 404', async () => {
    const { service, repository } = setup();
    repository.productExists.mockResolvedValueOnce(false);

    await expect(service.getSimilar('nope', 6)).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
    expect(repository.findSimilar).not.toHaveBeenCalled();
  });
});
