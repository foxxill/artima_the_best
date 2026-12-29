// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deleteImageSearch,
  getImageSearch,
  getSearchMeta,
  getSearchSuggest,
  getSimilarProducts,
  searchByImage,
  searchProducts,
  sendSearchFeedback,
} from './search';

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

  it('передаёт attr[...] и skip (этап 5.1)', async () => {
    const fetchMock = vi.fn(async () => json({ items: [], degraded: false }));
    vi.stubGlobal('fetch', fetchMock);

    await searchProducts({
      q: 'ваза',
      inStock: false,
      skip: ['price', 'color'],
      attributes: { material: ['keramika', 'steklo'] },
    });

    const expected = new URLSearchParams({
      q: 'ваза',
      skip: 'price,color',
      'attr[material]': 'keramika,steklo',
    }).toString();
    expect(fetchMock).toHaveBeenCalledWith(`/api/search?${expected}`, expect.anything());
  });
});

describe('getSearchMeta', () => {
  it('передаёт запрос и снятые чипы', async () => {
    const fetchMock = vi.fn(async () =>
      json({ raw: 'ваза', normalized: 'ваза', intent: 'PRODUCT', confidence: 0, chips: [] }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getSearchMeta('ваза', ['price']);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/search/meta?q=%D0%B2%D0%B0%D0%B7%D0%B0&skip=price',
      expect.anything(),
    );
  });
});

describe('getSearchSuggest', () => {
  it('передаёт префикс и лимит', async () => {
    const fetchMock = vi.fn(async () =>
      json({ queries: [], categories: [], brands: [], materials: [] }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getSearchSuggest('керам', 5);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/search/suggest?q=%D0%BA%D0%B5%D1%80%D0%B0%D0%BC&limit=5',
      expect.anything(),
    );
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

describe('обратная связь по выдаче (этап 5.3)', () => {
  it('sendSearchFeedback отправляет оценку, причину и queryId', async () => {
    const fetchMock = vi.fn(async () => json({ id: 'feedback-1' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendSearchFeedback({
      query: 'плед',
      verdict: 'NOT_RELEVANT',
      reason: 'не тот цвет',
      queryId: 'query-1',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/search/feedback',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          query: 'плед',
          verdict: 'NOT_RELEVANT',
          reason: 'не тот цвет',
          queryId: 'query-1',
        }),
      }),
    );
    expect(result).toEqual({ id: 'feedback-1' });
  });
});

describe('визуальный поиск (этап 5.2)', () => {
  it('searchByImage отправляет mediaId и кадрирование', async () => {
    const fetchMock = vi.fn(async () =>
      json({ refId: 'ref-1', status: 'READY', features: [], items: [], degraded: true }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await searchByImage({ mediaId: 'media-1', crop: { x: 0, y: 0, width: 0.5, height: 1 } });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/search/image',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ mediaId: 'media-1', crop: { x: 0, y: 0, width: 0.5, height: 1 } }),
      }),
    );
  });

  it('getImageSearch и deleteImageSearch кодируют refId', async () => {
    const fetchMock = vi.fn(async () => json({ refId: 'ref/1', features: [], items: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await getImageSearch('ref/1');
    expect(fetchMock).toHaveBeenCalledWith('/api/search/image/ref%2F1', expect.anything());

    await deleteImageSearch('ref/1');
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/search/image/ref%2F1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
