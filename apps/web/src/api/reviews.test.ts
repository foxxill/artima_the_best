// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listAdminReviews, restoreReview } from './reviews';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('listAdminReviews', () => {
  it('передаёт статус, курсор и лимит в query string', async () => {
    const fetchMock = vi.fn(async () => json({ items: [], nextCursor: null }, 200));
    vi.stubGlobal('fetch', fetchMock);

    await listAdminReviews({ status: 'HIDDEN', cursor: 'abc', limit: 20 });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/reviews?status=HIDDEN&cursor=abc&limit=20',
      expect.anything(),
    );
  });

  it('без параметров запрашивает /admin/reviews', async () => {
    const fetchMock = vi.fn(async () => json({ items: [], nextCursor: null }, 200));
    vi.stubGlobal('fetch', fetchMock);

    await listAdminReviews();

    expect(fetchMock).toHaveBeenCalledWith('/api/admin/reviews', expect.anything());
  });
});

describe('restoreReview', () => {
  it('отправляет POST /admin/reviews/:id/restore с причиной', async () => {
    const fetchMock = vi.fn(async () => json({ id: 'r1', status: 'VISIBLE' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    await restoreReview('r1', { internalReason: 'ошибка модератора' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/reviews/r1/restore',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ internalReason: 'ошибка модератора' }),
      }),
    );
  });
});
