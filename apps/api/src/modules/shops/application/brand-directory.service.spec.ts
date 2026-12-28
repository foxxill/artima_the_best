import { describe, expect, it, vi } from 'vitest';
import type {
  BrandCatalogPort,
  BrandCategoryRef,
  BrandShowcaseProduct,
} from '../../../shared/kernel/catalog/brand-catalog.port.js';
import type { Shop } from '../domain/shop.entity.js';
import type { ShopRepository } from '../domain/shop.repository.js';
import type { VerificationCaseRepository } from '../domain/verification.repository.js';
import { BrandDirectoryService } from './brand-directory.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function shop(id: string, overrides: Partial<Shop> = {}): Shop {
  return {
    id,
    ownerUserId: `owner-${id}`,
    slug: `brand-${id}`,
    name: `Бренд ${id}`,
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
    approvedAt: new Date(NOW.getTime() - 200 * DAY),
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

function showcase(id: string): BrandShowcaseProduct {
  return {
    id: `p-${id}`,
    slug: `product-${id}`,
    title: `Товар ${id}`,
    priceFromMinor: 100_000,
    imageUrl: null,
  };
}

interface Stubs {
  shops?: Shop[];
  newShops?: Shop[];
  categories?: Record<string, BrandCategoryRef[]>;
  showcase?: Record<string, BrandShowcaseProduct[]>;
  verified?: string[];
}

function build(stubs: Stubs = {}) {
  const shops = stubs.shops ?? [
    shop('a', { name: 'Альфа', city: 'Москва' }),
    shop('b', { name: 'Бета', city: 'Тверь', approvedAt: new Date(NOW.getTime() - 10 * DAY) }),
  ];
  const repository = {
    findPublic: vi.fn(async () => shops),
    findPublicApprovedSince: vi.fn(async () => stubs.newShops ?? []),
  };
  const catalog = {
    brandCategories: vi.fn(async () => new Map(Object.entries(stubs.categories ?? {}))),
    brandShowcase: vi.fn(async () => new Map(Object.entries(stubs.showcase ?? {}))),
  };
  const verification = {
    listVerifiedShopIds: vi.fn(async () => stubs.verified ?? []),
  };

  const service = new BrandDirectoryService(
    repository as unknown as ShopRepository,
    catalog as unknown as BrandCatalogPort,
    verification as unknown as VerificationCaseRepository,
  );
  return { service, repository, catalog, verification };
}

describe('BrandDirectoryService.listDirectory (PUB-07, CAT-15)', () => {
  it('отдаёт бренды A–Z с категориями, мини-витриной и фасетами', async () => {
    const { service } = build({
      categories: {
        a: [{ slug: 'svet', name: 'Свет' }],
        b: [{ slug: 'svet', name: 'Свет' }, { slug: 'tekstil', name: 'Текстиль' }],
      },
      showcase: { a: [showcase('a')] },
      verified: ['a'],
    });

    const view = await service.listDirectory({}, NOW);

    expect(view.total).toBe(2);
    expect(view.items.map((item) => item.shop.name)).toEqual(['Альфа', 'Бета']);
    expect(view.items[0]?.verified).toBe(true);
    expect(view.items[0]?.showcase).toHaveLength(1);
    expect(view.items[1]?.isNew).toBe(true);
    expect(view.facets.cities).toEqual([
      { city: 'Москва', count: 1 },
      { city: 'Тверь', count: 1 },
    ]);
    expect(view.facets.categories).toEqual([
      { slug: 'svet', name: 'Свет', count: 2 },
      { slug: 'tekstil', name: 'Текстиль', count: 1 },
    ]);
  });

  it('фильтрует по категории, городу, «новым» и поиску', async () => {
    const { service } = build({
      categories: {
        a: [{ slug: 'svet', name: 'Свет' }],
        b: [{ slug: 'tekstil', name: 'Текстиль' }],
      },
    });

    expect((await service.listDirectory({ category: 'svet' }, NOW)).items).toHaveLength(1);
    expect((await service.listDirectory({ city: 'тверь' }, NOW)).items[0]?.shop.id).toBe('b');
    expect((await service.listDirectory({ newOnly: true }, NOW)).items[0]?.shop.id).toBe('b');
    expect((await service.listDirectory({ q: 'альфа' }, NOW)).items[0]?.shop.id).toBe('a');
    expect((await service.listDirectory({ q: 'нет такого' }, NOW)).total).toBe(0);
  });

  it('фасеты считаются по всем брендам, а не по отфильтрованным', async () => {
    const { service } = build({
      categories: {
        a: [{ slug: 'svet', name: 'Свет' }],
        b: [{ slug: 'tekstil', name: 'Текстиль' }],
      },
    });

    const view = await service.listDirectory({ category: 'svet' }, NOW);

    expect(view.total).toBe(1);
    expect(view.facets.categories).toHaveLength(2);
  });
});

describe('BrandDirectoryService.listNewBrands (PUB-14, CAT-14)', () => {
  it('берёт бренды, допущенные за 90 дней', async () => {
    const fresh = shop('c', { approvedAt: new Date(NOW.getTime() - 5 * DAY) });
    const { service, repository } = build({ newShops: [fresh] });

    const items = await service.listNewBrands(NOW);

    expect(items.map((item) => item.shop.id)).toEqual(['c']);
    expect(items[0]?.isNew).toBe(true);
    const since = (repository.findPublicApprovedSince as unknown as { mock: { calls: Date[][] } })
      .mock.calls[0]?.[0];
    expect(since?.getTime()).toBe(NOW.getTime() - 90 * DAY);
  });

  it('пустой список брендов не ходит в каталог', async () => {
    const { service, catalog } = build({ newShops: [] });

    await expect(service.listNewBrands(NOW)).resolves.toEqual([]);
    expect(catalog.brandShowcase).not.toHaveBeenCalled();
  });
});
