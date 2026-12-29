import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type {
  SearchTaxonomyPort,
  SearchTaxonomySnapshot,
} from '../../../shared/kernel/catalog/search-taxonomy.port.js';
import type { CollectionSearchPort } from '../../../shared/kernel/editorial/collection-search.port.js';
import type { PlatformSettingsService } from '../../platform/index.js';
import type {
  BrandDirectoryService,
  BrandSearchHit,
  Shop,
  ShopsService,
} from '../../shops/index.js';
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

const taxonomy: SearchTaxonomySnapshot = {
  categories: [
    { slug: 'pledy', name: 'Пледы', path: '/dom/pledy/' },
    { slug: 'keramika', name: 'Керамика', path: '/dom/keramika/' },
  ],
  definitions: [
    {
      code: 'material',
      name: 'Материал',
      type: 'MULTISELECT',
      isFilterable: true,
      options: [
        {
          slug: 'keramika',
          value: 'Керамика',
          synonyms: ['керамическая', 'керамический'],
          productCount: 3,
        },
        { slug: 'sherst', value: 'Шерсть', synonyms: ['шерстяной'], productCount: 2 },
      ],
    },
    {
      code: 'color',
      name: 'Цвет',
      type: 'SELECT',
      isFilterable: true,
      options: [
        { slug: 'sinij', value: 'Синий', synonyms: ['синяя', 'синий'], productCount: 2 },
        { slug: 'krasnyj', value: 'Красный', synonyms: ['красная'], productCount: 1 },
      ],
    },
  ],
};

const synonyms = [
  { term: 'ceramika', canonical: 'керамика', kind: 'TRANSLIT' as const },
  { term: 'керамическая', canonical: 'керамика', kind: 'SYNONYM' as const },
  { term: 'вазы', canonical: 'ваза', kind: 'SYNONYM' as const },
  { term: 'пледы', canonical: 'плед', kind: 'SYNONYM' as const },
];

const brandHit: BrandSearchHit = {
  shopId: 'shop-1',
  slug: 'anna-shop',
  name: 'Мастерская Анны',
  city: 'Пермь',
  verified: true,
  isNew: false,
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
  options: {
    vector?: number[] | Error;
    shops?: Shop[];
    activeShopIds?: string[];
    brandHits?: BrandSearchHit[];
    collections?: { slug: string; title: string; description: string; coverUrl: string | null }[];
    trigram?: Map<string, string>;
    newBrandIds?: string[];
  } = {},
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
    findProductShopId: vi.fn(async (): Promise<string | null> => 'shop-1'),
    findSynonyms: vi.fn(async () => synonyms),
    findTrigramSynonyms: vi.fn(async () => options.trigram ?? new Map<string, string>()),
    saveSearchQuery: vi.fn(async (_input: unknown) => 'query-1'),
    recordQueryResults: vi.fn(async () => undefined),
    findPopularQueries: vi.fn(async () => ['керамика ваза']),
    findSuggestCategories: vi.fn(async () => [{ slug: 'keramika', name: 'Керамика' }]),
    deleteExpiredSearchQueries: vi.fn(async () => 0),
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
  const brands = {
    searchBrands: vi.fn(async () => options.brandHits ?? []),
    listNewBrandIds: vi.fn(async () => options.newBrandIds ?? []),
  };
  const taxonomyPort = { snapshot: vi.fn(async () => taxonomy) };
  const collections = {
    listPublished: vi.fn(
      async () =>
        options.collections ?? [
          {
            slug: 'keramika-sezona',
            title: 'Керамика сезона',
            description: 'Вазы и чашки',
            coverUrl: 'https://media.test/cover.webp',
          },
        ],
    ),
  };
  const config = {
    AI_SEARCH_QUERY_TTL_DAYS: 30,
    AI_SEARCH_TYPO_THRESHOLD: 0.4,
    AI_HISTORY_TTL_DAYS: 180,
  } as unknown as AppConfig;

  const service = new SearchService(
    repository as unknown as SearchRepository,
    provider as unknown as EmbeddingProvider,
    shops as unknown as ShopsService,
    settings as unknown as PlatformSettingsService,
    brands as unknown as BrandDirectoryService,
    taxonomyPort as unknown as SearchTaxonomyPort,
    collections as unknown as CollectionSearchPort,
    config,
  );

  return { service, repository, provider, shops, settings, brands, taxonomyPort, collections };
}

/** Тело запроса поиска с обязательными полями схемы. */
function query(overrides: Record<string, unknown> = {}) {
  return { q: 'плед', inStock: 'false' as const, limit: 24, attributes: {}, ...overrides };
}

describe('SearchService.searchProducts', () => {
  it('пустой запрос — 400, модель не вызывается', async () => {
    const { service, provider } = setup();

    await expect(service.searchProducts(query({ q: '' }))).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      httpStatus: 400,
    });
    expect(provider.embed).not.toHaveBeenCalled();
  });

  it('гибрид: фильтры уходят в оба запроса, ответ содержит meta и секции', async () => {
    const { service, repository, provider } = setup();

    const result = await service.searchProducts(
      query({
        q: 'плед',
        category: 'tekstil',
        minPriceMinor: 100_000,
        maxPriceMinor: 500_000,
        inStock: 'true',
        limit: 12,
      }),
    );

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
    });
    expect(result.degraded).toBe(false);
    expect(result.items.map((item) => item.id)).toEqual(['p-plain', 'p1']);
    expect(result.items[1]).toMatchObject({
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
    });
    expect(result.meta).toMatchObject({ raw: 'плед', normalized: 'плед', intent: 'PRODUCT' });
    expect(result.sections).toEqual({ brands: [], collections: [], materials: [] });
  });

  it('RRF поднимает товар, найденный и словами, и вектором', async () => {
    const { service, repository } = setup();
    repository.searchByVector.mockResolvedValue([
      row({ productId: 'p1', slug: 'one' }),
      row({ productId: 'p2', slug: 'two' }),
    ]);
    repository.searchByText.mockResolvedValue([
      row({ productId: 'p2', slug: 'two' }),
      row({ productId: 'p3', slug: 'three' }),
    ]);

    const result = await service.searchProducts(query({ limit: 3 }));

    expect(result.items.map((item) => item.id)).toEqual(['p2', 'p1', 'p3']);
    expect(result.items[0]?.score).toBeGreaterThan(result.items[1]?.score ?? 0);
  });

  it('извлекает чипы: цена, категория, материал и цвет', async () => {
    const { service, repository } = setup();

    const result = await service.searchProducts(query({ q: 'синяя керамическая ваза до 100' }));

    expect(result.meta.normalized).toBe('синяя керамика ваза до 100');
    expect(result.meta.intent).toBe('PRODUCT');
    expect(result.meta.chips).toEqual([
      {
        kind: 'PRICE',
        code: 'price',
        name: 'Цена',
        values: [{ slug: 'max', value: 'до 100 ₽' }],
        confidence: 0.9,
      },
      {
        kind: 'CATEGORY',
        code: 'category',
        name: 'Категория',
        values: [{ slug: 'keramika', value: 'Керамика' }],
        confidence: 0.95,
      },
      {
        kind: 'ATTRIBUTE',
        code: 'material',
        name: 'Материал',
        values: [{ slug: 'keramika', value: 'Керамика' }],
        confidence: 0.95,
      },
      {
        kind: 'ATTRIBUTE',
        code: 'color',
        name: 'Цвет',
        values: [{ slug: 'sinij', value: 'Синий' }],
        confidence: 0.95,
      },
    ]);
    expect(result.meta.confidence).toBe(0.94);
    expect(repository.searchByVector).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryPath: '/dom/keramika/',
        maxPriceMinor: 10_000,
        attributes: [
          { code: 'material', values: ['keramika'] },
          { code: 'color', values: ['sinij'] },
        ],
      }),
    );
  });

  it('skip снимает чип и его фильтр', async () => {
    const { service, repository } = setup();

    const result = await service.searchProducts(
      query({ q: 'синяя керамическая ваза до 100', skip: ['price', 'color'] }),
    );

    expect(result.meta.chips.map((chip) => chip.code)).toEqual(['category', 'material']);
    expect(repository.searchByVector).toHaveBeenCalledWith(
      expect.objectContaining({ attributes: [{ code: 'material', values: ['keramika'] }] }),
    );
    expect(repository.searchByVector).toHaveBeenCalledWith(
      expect.not.objectContaining({ maxPriceMinor: expect.anything() }),
    );
  });

  it('явный attr[...] перекрывает чип, неизвестный код — 422', async () => {
    const { service, repository } = setup();

    await service.searchProducts(
      query({ q: 'синяя керамическая ваза', attributes: { color: ['krasnyj'] } }),
    );
    expect(repository.searchByVector).toHaveBeenCalledWith(
      expect.objectContaining({
        attributes: [
          { code: 'material', values: ['keramika'] },
          { code: 'color', values: ['krasnyj'] },
        ],
      }),
    );

    await expect(
      service.searchProducts(query({ q: 'ваза', attributes: { nope: ['x'] } })),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 422 });
  });

  it('транслит «ceramika» даёт «керамика», опечатки правит словарь', async () => {
    const { service, repository } = setup({
      trigram: new Map([['керамик', 'керамика']]),
    });

    const translit = await service.searchProducts(query({ q: 'ceramika' }));
    expect(translit.meta.normalized).toBe('керамика');
    expect(translit.meta.intent).toBe('MATERIAL');

    const typo = await service.searchProducts(query({ q: 'керамик ваза' }));
    expect(typo.meta.normalized).toBe('керамика ваза');
    expect(repository.findTrigramSynonyms).toHaveBeenCalledWith(['керамик'], 0.4);
  });

  it('намерения: подарок, вопрос и бренд', async () => {
    const { service } = setup({ brandHits: [brandHit] });

    const gift = await service.searchProducts(query({ q: 'подарок маме до 80' }));
    expect(gift.meta.intent).toBe('GIFT');

    const info = await service.searchProducts(query({ q: 'как ухаживать за керамикой' }));
    expect(info.meta.intent).toBe('INFO');

    const brand = await service.searchProducts(query({ q: 'мастерская анны' }));
    expect(brand.meta.intent).toBe('BRAND');
    expect(brand.sections.brands).toEqual([
      {
        slug: 'anna-shop',
        name: 'Мастерская Анны',
        city: 'Пермь',
        verified: true,
        isNew: false,
      },
    ]);
  });

  it('секции: подборки и материалы по запросу', async () => {
    const { service } = setup();

    const result = await service.searchProducts(query({ q: 'керамика' }));

    expect(result.sections.collections).toEqual([
      {
        slug: 'keramika-sezona',
        title: 'Керамика сезона',
        coverUrl: 'https://media.test/cover.webp',
      },
    ]);
    expect(result.sections.materials).toEqual([
      { code: 'material', slug: 'keramika', value: 'Керамика', productCount: 3 },
    ]);
  });

  it('неизвестная категория — 404 до вызова модели', async () => {
    const { service, repository, provider } = setup();
    repository.findCategoryPath.mockResolvedValueOnce(null);

    await expect(
      service.searchProducts(query({ q: 'плед', category: 'nope' })),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND', httpStatus: 404 });
    expect(provider.embed).not.toHaveBeenCalled();
  });

  it('сбой провайдера — FTS и degraded: true', async () => {
    const { service, repository } = setup({ vector: new Error('AITUNNEL_DOWN') });

    const result = await service.searchProducts(query());

    expect(repository.searchByVector).not.toHaveBeenCalled();
    expect(repository.searchByText).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'плед',
        shopIds: ['shop-1'],
        inStock: false,
        limit: 24,
      }),
    );
    expect(result.degraded).toBe(true);
    expect(result.items[0]?.score).toBe(0.1);
  });

  it('неверная размерность вектора тоже деградирует, а не отдаёт мусор', async () => {
    const { service, repository } = setup({ vector: [1, 0] });

    const result = await service.searchProducts(query());

    expect(repository.searchByVector).not.toHaveBeenCalled();
    expect(repository.searchByText).toHaveBeenCalled();
    expect(result.degraded).toBe(true);
  });

  it('скрытая мастерская отфильтровывается после SQL-запроса', async () => {
    const { service } = setup({ shops: [{ ...shop, isHidden: true }] });

    const result = await service.searchProducts(query());

    expect(result.items).toEqual([]);
  });

  it('без витринных мастерских SQL не выполняется, но разбор запроса есть', async () => {
    const { service, repository, provider } = setup({ activeShopIds: [] });

    const result = await service.searchProducts(query());

    expect(result.items).toEqual([]);
    expect(result.degraded).toBe(false);
    expect(result.meta.normalized).toBe('плед');
    expect(provider.embed).not.toHaveBeenCalled();
    expect(repository.searchByVector).not.toHaveBeenCalled();
  });

  it('сохраняет разбор запроса с TTL', async () => {
    const { service, repository } = setup();

    await service.searchProducts(query({ q: 'пледы' }));

    expect(repository.saveSearchQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        raw: 'пледы',
        normalized: 'плед',
        intent: 'PRODUCT',
        confidence: 0.85,
      }),
    );
    const saved = vi.mocked(repository.saveSearchQuery).mock.calls[0]?.[0] as
      | { expiresAt: Date }
      | undefined;
    expect(saved?.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });
});

describe('SearchService.getMeta', () => {
  it('возвращает чипы без выдачи и без модели', async () => {
    const { service, provider, repository } = setup();

    const meta = await service.getMeta({ q: 'синяя керамическая ваза до 100' });

    expect(meta.normalized).toBe('синяя керамика ваза до 100');
    expect(meta.chips.map((chip) => chip.code)).toEqual([
      'price',
      'category',
      'material',
      'color',
    ]);
    expect(provider.embed).not.toHaveBeenCalled();
    expect(repository.searchByVector).not.toHaveBeenCalled();
  });

  it('пустой запрос — 400', async () => {
    const { service } = setup();

    await expect(service.getMeta({ q: '' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      httpStatus: 400,
    });
  });
});

describe('SearchService.suggest', () => {
  it('собирает запросы, категории, бренды и материалы', async () => {
    const { service, repository, brands } = setup({ brandHits: [brandHit] });

    const result = await service.suggest({ q: 'керам', limit: 5 });

    expect(repository.findPopularQueries).toHaveBeenCalledWith('керам', 5);
    expect(repository.findSuggestCategories).toHaveBeenCalledWith('керам', 5);
    expect(brands.searchBrands).toHaveBeenCalledWith('керам', 5);
    expect(result).toEqual({
      queries: ['керамика ваза'],
      categories: [{ slug: 'keramika', name: 'Керамика' }],
      brands: [{ slug: 'anna-shop', name: 'Мастерская Анны' }],
      materials: [{ code: 'material', slug: 'keramika', value: 'Керамика' }],
    });
  });

  it('пустой запрос — пустые списки без обращения к БД', async () => {
    const { service, repository } = setup();

    const result = await service.suggest({ q: '  ', limit: 5 });

    expect(result).toEqual({ queries: [], categories: [], brands: [], materials: [] });
    expect(repository.findPopularQueries).not.toHaveBeenCalled();
  });
});

describe('SearchService.getSimilar', () => {
  it('берёт порог из настроек и не вызывает модель', async () => {
    const { service, repository, provider, settings } = setup();

    const result = await service.getSimilar('p1', 6);

    expect(provider.embed).not.toHaveBeenCalled();
    expect(settings.getNumber).toHaveBeenCalledWith('similar_threshold', 0.55);
    // Кандидатов берётся с запасом: исходный бренд уступает первые 4 позиции (этап 5.2).
    expect(repository.findSimilar).toHaveBeenCalledWith({
      productId: 'p1',
      model: 'fake-model',
      threshold: 0.75,
      shopIds: ['shop-1'],
      inStock: true,
      limit: 10,
    });
    expect(result.items.map((item) => item.id)).toEqual(['p2']);
  });

  it('исходный бренд уходит из первых четырёх позиций, если есть альтернативы', async () => {
    const { service, repository, shops: shopsService } = setup();
    repository.findSimilar.mockResolvedValueOnce([
      row({ productId: 'own-1', shopId: 'shop-1' }),
      row({ productId: 'own-2', shopId: 'shop-1' }),
      row({ productId: 'alt-1', shopId: 'shop-2' }),
      row({ productId: 'own-3', shopId: 'shop-1' }),
      row({ productId: 'alt-2', shopId: 'shop-3' }),
      row({ productId: 'alt-3', shopId: 'shop-4' }),
      row({ productId: 'alt-4', shopId: 'shop-5' }),
      row({ productId: 'alt-5', shopId: 'shop-6' }),
    ]);
    shopsService.getShopsByIds.mockResolvedValue([
      shop,
      { ...shop, id: 'shop-2', slug: 'shop-2' },
      { ...shop, id: 'shop-3', slug: 'shop-3' },
      { ...shop, id: 'shop-4', slug: 'shop-4' },
      { ...shop, id: 'shop-5', slug: 'shop-5' },
      { ...shop, id: 'shop-6', slug: 'shop-6' },
    ]);

    const result = await service.getSimilar('p1', 6);

    expect(result.items.map((item) => item.id)).toEqual([
      'alt-1',
      'alt-2',
      'alt-3',
      'alt-4',
      'own-1',
      'own-2',
    ]);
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
