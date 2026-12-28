import { describe, expect, it } from 'vitest';
import type { ProductCard } from '../../api/types';
import { buildProductJsonLd, offerAvailability, priceMinorToDecimal } from './seo';

function card(overrides: Partial<ProductCard> = {}): ProductCard {
  return {
    id: 'p1',
    slug: 'pled',
    title: 'Плед крупной вязки',
    description: 'Тёплый плед ручной вязки',
    materials: ['шерсть'],
    tags: [],
    imageUrls: ['https://cdn.example.com/pled-1.jpg'],
    priceFromMinor: 450_000,
    leadTimeDays: null,
    publishedAt: '2026-01-01T00:00:00.000Z',
    category: { slug: 'tekstil', name: 'Текстиль', path: '/dom/tekstil/' },
    attributes: [],
    availability: {
      mode: 'IN_STOCK',
      canBuyNow: true,
      shipDate: null,
      stockLeft: 3,
      editionLeft: null,
      label: 'В наличии · осталось 3',
      badge: null,
    },
    delivery: {
      shippingPriceMinor: 0,
      pickupAvailable: true,
      estimate: {
        minDate: '2026-01-05T00:00:00.000Z',
        maxDate: '2026-01-09T00:00:00.000Z',
        minDays: 4,
        maxDays: 8,
      },
    },
    returns: { policy: null },
    brand: { verified: false, country: null, seller: null },
    taxNote: 'НДС включён в цену',
    shop: {
      slug: 'anna',
      name: 'Мастерская Анны',
      city: 'Пермь',
      logoUrl: null,
      returnPolicy: null,
      productionTerms: null,
      productionInfo: null,
      shippingPriceMinor: 0,
      pickupAvailable: true,
      vacation: null,
      acceptingOrders: true,
    },
    variants: [],
    ...overrides,
  };
}

describe('priceMinorToDecimal', () => {
  it('копейки → десятичная строка для schema.org', () => {
    expect(priceMinorToDecimal(450_000)).toBe('4500.00');
    expect(priceMinorToDecimal(123_456)).toBe('1234.56');
  });
});

describe('offerAvailability', () => {
  it('наличие — InStock, предзаказ — PreOrder, продано — OutOfStock', () => {
    expect(offerAvailability(card())).toBe('https://schema.org/InStock');
    expect(
      offerAvailability(
        card({ availability: { ...card().availability, mode: 'PREORDER', canBuyNow: true } }),
      ),
    ).toBe('https://schema.org/PreOrder');
    expect(
      offerAvailability(
        card({ availability: { ...card().availability, canBuyNow: false } }),
      ),
    ).toBe('https://schema.org/OutOfStock');
  });
});

describe('buildProductJsonLd (PDP-25)', () => {
  it('собирает Product, Offer, Brand и BreadcrumbList одним графом', () => {
    const data = buildProductJsonLd({
      product: card(),
      url: 'https://artima.example/p/pled-p1',
      crumbs: [
        { name: 'Все категории', url: 'https://artima.example/categories' },
        { name: 'Плед крупной вязки' },
      ],
    });

    expect(data['@context']).toBe('https://schema.org');
    const graph = data['@graph'] as Array<Record<string, unknown>>;
    expect(graph[0]).toMatchObject({
      '@type': 'Product',
      name: 'Плед крупной вязки',
      material: 'шерсть',
      brand: { '@type': 'Brand', name: 'Мастерская Анны' },
      offers: {
        '@type': 'Offer',
        url: 'https://artima.example/p/pled-p1',
        priceCurrency: 'RUB',
        price: '4500.00',
        availability: 'https://schema.org/InStock',
        seller: { '@type': 'Organization', name: 'Мастерская Анны' },
      },
    });
    expect(graph[1]).toEqual({
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Все категории',
          item: 'https://artima.example/categories',
        },
        { '@type': 'ListItem', position: 2, name: 'Плед крупной вязки' },
      ],
    });
  });

  it('без материалов не добавляет пустое поле material', () => {
    const data = buildProductJsonLd({
      product: card({ materials: [] }),
      url: 'https://artima.example/p/pled-p1',
      crumbs: [],
    });

    const graph = data['@graph'] as Array<Record<string, unknown>>;
    expect(graph[0]).not.toHaveProperty('material');
  });
});
