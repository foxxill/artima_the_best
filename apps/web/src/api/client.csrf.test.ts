import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';

afterEach(() => {
  document.cookie = 'csrf_token=; Max-Age=0; path=/';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('apiRequest: CSRF и обновление сессии', () => {
  it('добавляет x-csrf-token из cookie в изменяющие запросы и не добавляет в GET', async () => {
    document.cookie = 'csrf_token=token-123; path=/';
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => jsonResponse({ ok: true }, 200),
    );
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/cart/items', { method: 'POST', body: '{}' });
    await apiRequest('/cart');

    const postHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    const getHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Headers;
    expect(postHeaders.get('x-csrf-token')).toBe('token-123');
    expect(getHeaders.get('x-csrf-token')).toBeNull();
  });

  it('на 401 INVALID_TOKEN обновляет сессию и повторяет запрос', async () => {
    document.cookie = 'csrf_token=token-123; path=/';
    let cartCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse({ user: { userId: 'u1' } }, 200);
      }
      cartCalls += 1;
      return cartCalls === 1
        ? jsonResponse({ code: 'INVALID_TOKEN', message: 'Токен недействителен или истёк' }, 401)
        : jsonResponse({ items: [] }, 200);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/cart')).resolves.toEqual({ items: [] });
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toEqual(['/api/cart', '/api/auth/refresh', '/api/cart']);
  });

  it('на 401 UNAUTHORIZED refresh не вызывает', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ code: 'UNAUTHORIZED', message: 'Требуется вход' }, 401),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/cart')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
