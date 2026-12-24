// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteMedia, uploadImage } from './media';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function photo(): File {
  return new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });
}

describe('uploadImage', () => {
  it('проходит три шага: intent → PUT в хранилище → complete', async () => {
    const urls: string[] = [];
    const inits: Array<RequestInit | undefined> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        urls.push(url);
        inits.push(init);

        if (url === '/api/media/uploads') {
          return json(
            {
              mediaId: 'm1',
              uploadUrl: 'https://s3.test/put',
              expiresAt: '2026-01-01T00:10:00.000Z',
              maxBytes: 10_485_760,
            },
            201,
          );
        }
        if (url === 'https://s3.test/put') {
          return new Response(null, { status: 200 });
        }
        if (url === '/api/media/m1/complete') {
          return json(
            {
              id: 'm1',
              status: 'READY',
              width: 640,
              height: 480,
              urls: {
                full: 'https://media.test/full.webp',
                card: 'https://media.test/card.webp',
                thumb: 'https://media.test/thumb.webp',
              },
            },
            201,
          );
        }
        return new Response(null, { status: 404 });
      }),
    );

    const result = await uploadImage(photo());

    expect(result).toEqual({
      mediaId: 'm1',
      url: 'https://media.test/full.webp',
      thumbUrl: 'https://media.test/thumb.webp',
      width: 640,
      height: 480,
    });
    expect(urls).toEqual(['/api/media/uploads', 'https://s3.test/put', '/api/media/m1/complete']);
    // Файл уходит прямо в S3 с типом, который входит в подпись.
    expect(inits[1]).toMatchObject({ method: 'PUT' });
    expect(new Headers(inits[1]?.headers).get('content-type')).toBe('image/png');
  });

  it('не отправляет файл, если тип не поддерживается', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
    await expect(uploadImage(svg)).rejects.toThrow('JPEG, PNG, WebP и AVIF');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ошибка PUT не маскируется: файл не считается загруженным', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/media/uploads') {
          return json(
            {
              mediaId: 'm1',
              uploadUrl: 'https://s3.test/put',
              expiresAt: '2026-01-01T00:10:00.000Z',
              maxBytes: 10_485_760,
            },
            201,
          );
        }
        return new Response(null, { status: 403 });
      }),
    );

    await expect(uploadImage(photo())).rejects.toThrow('403');
  });

  it('ошибка complete приходит как ApiError с кодом домена', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/media/uploads') {
          return json(
            {
              mediaId: 'm1',
              uploadUrl: 'https://s3.test/put',
              expiresAt: '2026-01-01T00:10:00.000Z',
              maxBytes: 10_485_760,
            },
            201,
          );
        }
        if (url === 'https://s3.test/put') {
          return new Response(null, { status: 200 });
        }
        return json({ code: 'MEDIA_NOT_READY', message: 'Файл ещё не обработан' }, 422);
      }),
    );

    await expect(uploadImage(photo())).rejects.toMatchObject({
      status: 422,
      code: 'MEDIA_NOT_READY',
    });
  });
});

describe('deleteMedia', () => {
  it('отправляет DELETE /media/:id', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await deleteMedia('m1');

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/media/m1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('409 MEDIA_IN_USE приходит как ApiError с кодом', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ code: 'MEDIA_IN_USE', message: 'Файл используется' }, 409)),
    );

    await expect(deleteMedia('m1')).rejects.toMatchObject({
      status: 409,
      code: 'MEDIA_IN_USE',
    });
  });
});
