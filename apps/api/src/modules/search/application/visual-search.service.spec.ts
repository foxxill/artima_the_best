import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { MediaService } from '../../media/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { ImageAnalysis } from '../domain/image-features.js';
import type {
  ImageReferenceRecord,
  SaveImageReferenceInput,
} from '../domain/image-reference.entity.js';
import type { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import type { ImageAnalyzer } from '../domain/ports/image-analyzer.port.js';
import type { ImageModerationPort } from '../domain/ports/image-moderation.port.js';
import type { SearchRow } from '../domain/search-result.entity.js';
import type { SearchRepository } from '../domain/search.repository.js';
import { VisualSearchService } from './visual-search.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

const analysis: ImageAnalysis = {
  width: 800,
  height: 600,
  red: 30,
  green: 90,
  blue: 200,
  brightness: 0.2,
  saturation: 0.85,
};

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

function row(overrides: Partial<SearchRow> = {}): SearchRow {
  return {
    productId: 'p1',
    shopId: 'shop-1',
    title: 'Синяя ваза',
    slug: 'sinyaa-vaza',
    priceFromMinor: 450_000,
    imageUrls: ['https://media.test/vaza.webp'],
    imageThumbUrls: ['https://media.test/vaza-thumb.webp'],
    publishedAt: NOW,
    score: 0.91,
    ...overrides,
  };
}

function record(overrides: Partial<ImageReferenceRecord> = {}): ImageReferenceRecord {
  return {
    id: 'ref-1',
    userId: 'u1',
    guestSessionId: null,
    mediaId: 'media-1',
    model: 'fake-model',
    features: [
      { code: 'color', name: 'Цвет', value: 'Синий', slug: 'sinij', confidence: 0.55 },
    ],
    status: 'READY',
    expiresAt: new Date(Date.now() + DAY_MS),
    vector: [1, 0, 0],
    ...overrides,
  };
}

function setup(
  options: {
    vector?: number[] | Error;
    moderation?: { allowed: boolean; reason?: string };
    completeError?: Error;
    reference?: ImageReferenceRecord | null;
    expired?: { id: string; mediaId: string }[];
  } = {},
) {
  const repository = {
    searchByVector: vi.fn(async () => [row()]),
    searchByText: vi.fn(async () => [row({ productId: 'p-plain', score: 0.1 })]),
    saveImageReference: vi.fn(async (_input: SaveImageReferenceInput) => 'ref-1'),
    findImageReference: vi.fn(async () => options.reference ?? null),
    deleteImageReference: vi.fn(async () => undefined),
    findExpiredImageReferences: vi.fn(async () => options.expired ?? []),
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
    listActiveShopIds: vi.fn(async () => ['shop-1']),
    getShopsByIds: vi.fn(async () => [shop]),
  };
  const media = {
    completeUpload: vi.fn(async () => {
      if (options.completeError) {
        throw options.completeError;
      }
      return { id: 'media-1', status: 'READY', width: 800, height: 600 };
    }),
    readReference: vi.fn(async () => ({
      id: 'media-1',
      body: Buffer.from('webp'),
      width: 800,
      height: 600,
      mimeType: 'image/webp',
      sizeBytes: 1024,
    })),
    syncReferenceMedia: vi.fn(async () => undefined),
    detachReferenceMedia: vi.fn(async () => undefined),
    deleteReference: vi.fn(async () => undefined),
  };
  const analyzer = { analyze: vi.fn(async () => analysis) };
  const moderation = {
    check: vi.fn(async () =>
      options.moderation?.allowed === false
        ? { allowed: false as const, reason: options.moderation.reason ?? 'TOO_SMALL' }
        : { allowed: true as const },
    ),
  };
  const config = {
    AI_IMAGE_REFERENCE_TTL_DAYS: 30,
    AI_HISTORY_TTL_DAYS: 180,
  } as unknown as AppConfig;

  const service = new VisualSearchService(
    repository as unknown as SearchRepository,
    provider as unknown as EmbeddingProvider,
    shops as unknown as ShopsService,
    media as unknown as MediaService,
    analyzer as unknown as ImageAnalyzer,
    moderation as unknown as ImageModerationPort,
    config,
  );

  return { service, repository, provider, shops, media, analyzer, moderation };
}

describe('VisualSearchService.createReference', () => {
  it('считает признаки, эмбеддинг и сохраняет референс с TTL', async () => {
    const { service, repository, media, provider } = setup();

    const result = await service.createReference({ userId: 'u1' }, { mediaId: 'media-1' });

    expect(media.completeUpload).toHaveBeenCalledWith('u1', 'media-1');
    expect(provider.embed).toHaveBeenCalledWith(['синий тёмный горизонтальный предмет'], {
      timeoutMs: 5_000,
    });
    expect(repository.searchByVector).toHaveBeenCalledWith({
      shopIds: ['shop-1'],
      inStock: false,
      limit: 24,
      vector: [1, 0, 0],
      model: 'fake-model',
    });
    expect(result).toMatchObject({ refId: 'ref-1', status: 'READY', degraded: false });
    expect(result.features.map((feature) => feature.code)).toEqual([
      'color',
      'tone',
      'saturation',
      'shape',
    ]);
    expect(result.items.map((item) => item.id)).toEqual(['p1']);

    const saved = repository.saveImageReference.mock.calls[0]?.[0] as
      | { expiresAt: Date; owner: { userId?: string }; vector: number[] }
      | undefined;
    expect(saved?.owner).toEqual({ userId: 'u1' });
    expect(saved?.vector).toEqual([1, 0, 0]);
    // TTL референса вошедшего — история AI (`AI_HISTORY_TTL_DAYS`, этап 5.4).
    const ttlDays = ((saved?.expiresAt.getTime() ?? 0) - Date.now()) / DAY_MS;
    expect(ttlDays).toBeGreaterThan(179.9);
    expect(ttlDays).toBeLessThanOrEqual(180);
    expect(media.syncReferenceMedia).toHaveBeenCalledWith('u1', 'ref-1', ['media-1']);
  });

  it('гостю владелец файла — гостевая сессия, TTL — 30 дней (`D-15`)', async () => {
    const { service, media, repository } = setup();

    await service.createReference({ guestSessionId: 'session-1' }, { mediaId: 'media-1' });

    expect(media.completeUpload).toHaveBeenCalledWith('guest:session-1', 'media-1');
    expect(repository.saveImageReference).toHaveBeenCalledWith(
      expect.objectContaining({ owner: { guestSessionId: 'session-1' } }),
    );
    const saved = repository.saveImageReference.mock.calls[0]?.[0] as
      | { expiresAt: Date }
      | undefined;
    const ttlDays = ((saved?.expiresAt.getTime() ?? 0) - Date.now()) / DAY_MS;
    expect(ttlDays).toBeGreaterThan(29.9);
    expect(ttlDays).toBeLessThanOrEqual(30);
  });

  it('недоступный провайдер — выдача по словам и degraded: true', async () => {
    const { service, repository } = setup({ vector: new Error('AITUNNEL_DOWN') });

    const result = await service.createReference({ userId: 'u1' }, { mediaId: 'media-1' });

    expect(repository.searchByVector).not.toHaveBeenCalled();
    expect(repository.searchByText).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'синий', shopIds: ['shop-1'], limit: 24 }),
    );
    expect(result.degraded).toBe(true);
    expect(repository.saveImageReference).toHaveBeenCalledWith(
      expect.objectContaining({ vector: null, model: '' }),
    );
  });

  it('недопустимое изображение — нейтральный отказ 422 IMAGE_REJECTED', async () => {
    const { service, repository } = setup({ moderation: { allowed: false, reason: 'TOO_SMALL' } });

    await expect(
      service.createReference({ userId: 'u1' }, { mediaId: 'media-1' }),
    ).rejects.toMatchObject({ code: 'IMAGE_REJECTED', httpStatus: 422 });
    expect(repository.saveImageReference).not.toHaveBeenCalled();
  });

  it('битый файл на подтверждении загрузки тоже даёт IMAGE_REJECTED', async () => {
    const { service } = setup({
      completeError: DomainError.validation('MEDIA_INVALID_IMAGE', 'Изображение повреждено'),
    });

    await expect(
      service.createReference({ userId: 'u1' }, { mediaId: 'media-1' }),
    ).rejects.toMatchObject({ code: 'IMAGE_REJECTED', httpStatus: 422 });
  });

  it('чужой файл остаётся 404 MEDIA_NOT_FOUND', async () => {
    const { service } = setup({
      completeError: DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден'),
    });

    await expect(
      service.createReference({ userId: 'u1' }, { mediaId: 'media-1' }),
    ).rejects.toMatchObject({ code: 'MEDIA_NOT_FOUND', httpStatus: 404 });
  });
});

describe('VisualSearchService.getReference', () => {
  it('пересчитывает выдачу по сохранённому вектору', async () => {
    const { service, repository, provider } = setup({ reference: record() });

    const result = await service.getReference({ userId: 'u1' }, 'ref-1');

    expect(provider.embed).not.toHaveBeenCalled();
    expect(repository.searchByVector).toHaveBeenCalledWith(
      expect.objectContaining({ vector: [1, 0, 0], model: 'fake-model' }),
    );
    expect(result).toMatchObject({ refId: 'ref-1', degraded: false });
  });

  it('чужой и истёкший референс — 404', async () => {
    const foreign = setup({ reference: record({ userId: 'other' }) });
    await expect(foreign.service.getReference({ userId: 'u1' }, 'ref-1')).rejects.toMatchObject({
      code: 'IMAGE_REFERENCE_NOT_FOUND',
      httpStatus: 404,
    });

    const expired = setup({ reference: record({ expiresAt: new Date(Date.now() - DAY_MS) }) });
    await expect(expired.service.getReference({ userId: 'u1' }, 'ref-1')).rejects.toMatchObject({
      code: 'IMAGE_REFERENCE_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('VisualSearchService.deleteReference', () => {
  it('удаляет вектор вместе с файлом', async () => {
    const { service, repository, media } = setup({ reference: record() });

    await service.deleteReference({ userId: 'u1' }, 'ref-1');

    expect(repository.deleteImageReference).toHaveBeenCalledWith('ref-1');
    expect(media.detachReferenceMedia).toHaveBeenCalledWith('ref-1');
    expect(media.deleteReference).toHaveBeenCalledWith('media-1');
  });

  it('повторное удаление — не ошибка, чужой референс — 404', async () => {
    const missing = setup({ reference: null });
    await expect(
      missing.service.deleteReference({ userId: 'u1' }, 'ref-1'),
    ).resolves.toBeUndefined();
    expect(missing.media.deleteReference).not.toHaveBeenCalled();

    const foreign = setup({ reference: record({ userId: 'other' }) });
    await expect(foreign.service.deleteReference({ userId: 'u1' }, 'ref-1')).rejects.toMatchObject({
      code: 'IMAGE_REFERENCE_NOT_FOUND',
    });
    expect(foreign.repository.deleteImageReference).not.toHaveBeenCalled();
  });
});

describe('VisualSearchService.cleanupExpired', () => {
  it('удаляет истёкшие референсы вместе с файлами', async () => {
    const { service, repository, media } = setup({
      expired: [
        { id: 'ref-1', mediaId: 'media-1' },
        { id: 'ref-2', mediaId: 'media-2' },
      ],
    });

    await expect(service.cleanupExpired(50)).resolves.toBe(2);

    expect(repository.findExpiredImageReferences).toHaveBeenCalledWith(expect.any(Date), 50);
    expect(repository.deleteImageReference).toHaveBeenCalledWith('ref-1');
    expect(repository.deleteImageReference).toHaveBeenCalledWith('ref-2');
    expect(media.deleteReference).toHaveBeenCalledWith('media-1');
    expect(media.deleteReference).toHaveBeenCalledWith('media-2');
  });
});
