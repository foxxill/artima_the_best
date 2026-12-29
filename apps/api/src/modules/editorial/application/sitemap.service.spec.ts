import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { CatalogService, Category } from '../../catalog/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { CollectionWithItems } from '../domain/collection.entity.js';
import type { CollectionRepository } from '../domain/collection.repository.js';
import { SitemapService } from './sitemap.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const BASE_URL = 'https://shop.example.com';

function category(overrides: Partial<Category> = {}): Category {
  return {
    id: 'c1',
    parentId: null,
    slug: 'dom',
    name: 'Дом и объекты',
    path: '/dom/',
    depth: 0,
    position: 0,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    ...overrides,
  };
}

function shop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUserId: 'owner-1',
    slug: 'keramika',
    name: 'Керамика',
    description: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
    city: null,
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    status: 'ACTIVE',
    isHidden: false,
    approvedAt: NOW,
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

function collection(overrides: Partial<CollectionWithItems> = {}): CollectionWithItems {
  return {
    id: 'col-1',
    slug: 'limit',
    title: 'Лимит',
    description: '',
    status: 'PUBLISHED',
    isSponsored: false,
    position: 0,
    publishedAt: NOW,
    curatorName: null,
    createdByUserId: 'editor-1',
    createdAt: NOW,
    updatedAt: NOW,
    items: [],
    ...overrides,
  };
}

function setup(options: {
  readonly categories?: Category[];
  readonly shops?: Shop[];
  readonly collections?: CollectionWithItems[];
  readonly products?: { id: string; slug: string; updatedAt: Date }[];
}) {
  const catalog = {
    listVisibleCategories: vi.fn(async () => options.categories ?? []),
    listSitemapProducts: vi.fn(async () => options.products ?? []),
  };
  const shops = { listPublicShops: vi.fn(async () => options.shops ?? []) };
  const collections = { listPublished: vi.fn(async () => options.collections ?? []) };
  const service = new SitemapService(
    catalog as unknown as CatalogService,
    shops as unknown as ShopsService,
    collections as unknown as CollectionRepository,
    { WEB_PUBLIC_URL: BASE_URL } as AppConfig,
  );
  return { service, catalog, shops, collections };
}

describe('SitemapService (этап 4.7)', () => {
  it('собирает статику, категории, бренды, подборки и товары в одном XML', async () => {
    const { service, catalog } = setup({
      categories: [
        category(),
        category({ id: 'c2', parentId: 'c1', slug: 'tekstil', path: '/dom/tekstil/', depth: 1 }),
        category({ id: 'c3', parentId: 'c2', slug: 'pledy', path: '/dom/tekstil/pledy/', depth: 2 }),
      ],
      shops: [shop()],
      collections: [collection()],
      products: [{ id: 'p1', slug: 'pled', updatedAt: new Date('2026-02-01T00:00:00.000Z') }],
    });

    const xml = await service.getSitemapXml();

    expect(xml).toContain(`<loc>${BASE_URL}/</loc>`);
    expect(xml).toContain(`<loc>${BASE_URL}/c/dom</loc>`);
    expect(xml).toContain(`<loc>${BASE_URL}/c/dom/tekstil</loc>`);
    expect(xml).not.toContain('/c/dom/tekstil/pledy');
    expect(xml).toContain(`<loc>${BASE_URL}/b/keramika</loc>`);
    expect(xml).toContain(`<loc>${BASE_URL}/selects/limit</loc>`);
    expect(xml).toContain(
      `<url><loc>${BASE_URL}/p/pled-p1</loc><lastmod>2026-02-01</lastmod></url>`,
    );
    expect(catalog.listSitemapProducts).toHaveBeenCalledWith(['shop-1'], 5000);
  });

  it('скрытый и приостановленный бренд не попадает, его товары не запрашиваются', async () => {
    const { service, catalog } = setup({
      shops: [
        shop(),
        shop({ id: 'shop-2', slug: 'skrytyy', isHidden: true }),
        shop({ id: 'shop-3', slug: 'priostanovlen', status: 'SUSPENDED' }),
      ],
    });

    const xml = await service.getSitemapXml();

    expect(xml).toContain('/b/keramika');
    expect(xml).not.toContain('/b/skrytyy');
    expect(xml).not.toContain('/b/priostanovlen');
    expect(catalog.listSitemapProducts).toHaveBeenCalledWith(['shop-1'], 5000);
  });

  it('без видимых брендов товары не запрашиваются вовсе', async () => {
    const { service, catalog } = setup({ shops: [] });

    const xml = await service.getSitemapXml();

    expect(catalog.listSitemapProducts).toHaveBeenCalledWith([], 5000);
    expect(xml).toContain(`<loc>${BASE_URL}/</loc>`);
  });

  it('robots.txt указывает sitemap и закрывает служебные разделы', () => {
    const { service } = setup({});

    const robots = service.getRobotsTxt();

    expect(robots).toContain('Disallow: /admin');
    expect(robots).toContain('Disallow: /seller');
    expect(robots).toContain(`Sitemap: ${BASE_URL}/sitemap.xml`);
  });
});
