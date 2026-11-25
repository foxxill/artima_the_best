// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSimilarProducts, searchProducts } from './search';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('searchProducts', () => {
  it('собирает query string с кириллицей и фильтрами', async () => {
    const fetchMock = vi.fn(async () =>
      json({
        items: [
          {
            id: 'p1',
            slug: 'pled',
            title: 'Плед',
            shopId: 's1',
            shopSlug: 'anna',
            shopName: 'Анна',
            priceFromMinor: 450_000,
            imageUrls: [],
            publishedAt: '2026-01-01T00:00:00.000Z',
            score: 0.91,
          },
        ],
        degraded: true,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await searchProducts({
      q: 'плед крупной вязки',
      category: 'pledy',
      minPriceMinor: 100_000,
      maxPriceMinor: 900_000,
      inStock: true,
      limit: 12,
    });

    const expected = new URLSearchParams({
      q: 'плед крупной вязки',
      category: 'pledy',
      minPriceMinor: '100000',
      maxPriceMinor: '900000',
      inStock: 'true',
      limit: '12',
    }).toString();
    expect(fetchMock).toHaveBeenCalledWith(`/api/search?${expected}`, expect.anything());
    expect(result.degraded).toBe(true);
    expect(result.items[0]?.score).toBe(0.91);
  });

  it('не отправляет пустые фильтры', async () => {
    const fetchMock = vi.fn(async () => json({ items: [], degraded: false }));
    vi.stubGlobal('fetch', fetchMock);

    await searchProducts({ q: 'плед', inStock: false });

    expect(fetchMock).toHaveBeenCalledWith('/api/search?q=%D0%BF%D0%BB%D0%B5%D0%B4', expect.anything());
  });
});

describe('getSimilarProducts', () => {
  it('кодирует id и передаёт лимит', async () => {
    const fetchMock = vi.fn(async () => json({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await getSimilarProducts('p/1', 6);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/products/p%2F1/similar?limit=6',
      expect.anything(),
    );
  });
});
