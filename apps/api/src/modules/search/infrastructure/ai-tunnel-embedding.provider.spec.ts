import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../../shared/kernel/config/index.js';
import { AiTunnelEmbeddingProvider } from './ai-tunnel-embedding.provider.js';

const baseEnv = {
  NODE_ENV: 'test',
  APP_PUBLIC_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://localhost:5432/test',
  AUTH_DEV_JWT_SECRET: 'a'.repeat(32),
};

function build(overrides: NodeJS.ProcessEnv = {}): AiTunnelEmbeddingProvider {
  return new AiTunnelEmbeddingProvider(
    loadConfig({
      ...baseEnv,
      AI_BASE_URL: 'https://ai.test/v1',
      AI_API_KEY: 'secret-key',
      EMBEDDING_MODEL: 'embed-5-fast',
      EMBEDDING_DIMENSIONS: '3',
      ...overrides,
    }),
  );
}

function jsonResponse(body: unknown, init: { ok?: boolean; status?: number } = {}) {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AiTunnelEmbeddingProvider', () => {
  it('отправляет модель и тексты, возвращает векторы', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [
          { embedding: [0.1, 0.2, 0.3] },
          { embedding: [0.4, 0.5, 0.6] },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const vectors = await build().embed(['плед', 'свеча']);

    expect(vectors).toEqual([
      [0.1, 0.2, 0.3],
      [0.4, 0.5, 0.6],
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://ai.test/v1/embeddings');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-key');
    expect(JSON.parse(String(init.body))).toEqual({
      model: 'embed-5-fast',
      input: ['плед', 'свеча'],
      dimensions: 3,
    });
  });

  it('не ходит в сеть без AI-конфига', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const provider = build({ AI_API_KEY: undefined, AI_BASE_URL: undefined });

    await expect(provider.embed(['текст'])).rejects.toThrow(/EMBEDDING_UNAVAILABLE/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('не дергает провайдера на пустой список', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(build().embed([])).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('превращает HTTP-ошибку в исключение', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'boom' }, { ok: false, status: 502 })),
    );

    await expect(build().embed(['текст'])).rejects.toThrow(/EMBEDDING_HTTP_502/);
  });

  it('отклоняет неверное число векторов и размерность', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ data: [{ embedding: [0.1, 0.2, 0.3] }] })));

    await expect(build().embed(['a', 'b'])).rejects.toThrow(/EMBEDDING_COUNT_MISMATCH/);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ data: [{ embedding: [0.1, 0.2] }] })),
    );
    await expect(build().embed(['a'])).rejects.toThrow(/EMBEDDING_DIMENSION_MISMATCH/);
  });

  it('отклоняет NaN в векторе, а не пишет мусор', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ data: [{ embedding: [0.1, Number.NaN, 0.3] }] })),
    );

    await expect(build().embed(['a'])).rejects.toThrow(/EMBEDDING_INVALID_VALUE/);
  });
});
