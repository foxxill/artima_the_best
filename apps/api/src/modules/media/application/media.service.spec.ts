import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../../shared/kernel/config/index.js';
import type { ObjectStorage } from '../../../shared/kernel/storage/object-storage.js';
import type { MediaAsset } from '../domain/media.entity.js';
import type { MediaRepository } from '../domain/media.repository.js';
import type { ImageProcessor, ProcessedImage } from '../domain/ports/image-processor.port.js';
import { MediaService } from './media.service.js';

const config = loadConfig({
  NODE_ENV: 'test',
  APP_PUBLIC_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://localhost:5432/test',
  AUTH_DEV_JWT_SECRET: 'a'.repeat(32),
  S3_BUCKET: 'art-shop',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
  MEDIA_PUBLIC_BASE_URL: 'https://media.test',
  MEDIA_MAX_BYTES: '1024',
  MEDIA_UPLOAD_TTL_SECONDS: '600',
});

const NOW = new Date('2026-01-01T00:00:00.000Z');

function asset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: 'media-1',
    ownerUserId: 'u1',
    purpose: 'PRODUCT',
    bucket: 'art-shop',
    storageKey: 'media/source/source-1',
    mimeType: 'image/webp',
    sizeBytes: 400,
    width: 2000,
    height: 1000,
    checksumSha256: 'sha-1',
    status: 'READY',
    derivatives: [
      {
        kind: 'full',
        storageKey: 'media/public/media-1/full.webp',
        width: 2000,
        height: 1000,
        sizeBytes: 400,
      },
      {
        kind: 'card',
        storageKey: 'media/public/media-1/card.webp',
        width: 800,
        height: 400,
        sizeBytes: 200,
      },
      {
        kind: 'thumb',
        storageKey: 'media/public/media-1/thumb.webp',
        width: 320,
        height: 160,
        sizeBytes: 100,
      },
    ],
    createdAt: NOW,
    ...overrides,
  };
}

const processed: ProcessedImage = {
  mimeType: 'image/webp',
  width: 2000,
  height: 1000,
  sizeBytes: 400,
  checksumSha256: 'a'.repeat(64),
  variants: [
    { kind: 'full', body: Buffer.from('full'), width: 2000, height: 1000, sizeBytes: 400 },
    { kind: 'card', body: Buffer.from('card'), width: 800, height: 400, sizeBytes: 200 },
    { kind: 'thumb', body: Buffer.from('thumb'), width: 320, height: 160, sizeBytes: 100 },
  ],
};

interface Overrides {
  media?: Record<string, unknown>;
  storage?: Record<string, unknown>;
  images?: Record<string, unknown>;
}

function build(overrides: Overrides = {}) {
  const media = {
    assertAttachable: vi.fn(async () => undefined),
    createPending: vi.fn(async (data: { storageKey: string }) =>
      asset({ status: 'PENDING', derivatives: [], storageKey: data.storageKey }),
    ),
    findById: vi.fn(async () => asset()),
    findByIds: vi.fn(async () => [asset()]),
    markReady: vi.fn(async () => asset()),
    markFailed: vi.fn(async () => undefined),
    markDeleted: vi.fn(async () => undefined),
    syncUsages: vi.fn(async () => undefined),
    deleteUsagesForOwner: vi.fn(async () => undefined),
    countUsages: vi.fn(async () => 0),
    findPendingCleanupIds: vi.fn(async () => []),
    findOrphanReadyIds: vi.fn(async () => []),
    ...overrides.media,
  };
  const storage = {
    presignPut: vi.fn(async () => 'https://s3.test/put'),
    put: vi.fn(async () => undefined),
    head: vi.fn(async () => ({ sizeBytes: 512 })),
    get: vi.fn(async () => ({
      body: Buffer.from('source'),
      contentType: 'image/png',
      sizeBytes: 512,
    })),
    delete: vi.fn(async () => undefined),
    publicUrl: (key: string) => `https://media.test/${key}`,
    ...overrides.storage,
  };
  const images = { process: vi.fn(async () => processed), ...overrides.images };

  const service = new MediaService(
    media as unknown as MediaRepository,
    storage as unknown as ObjectStorage,
    images as unknown as ImageProcessor,
    config,
  );

  return { service, media, storage, images };
}

describe('MediaService', () => {
  it('не выдаёт presigned URL на файл больше лимита', async () => {
    const { service, media, storage } = build();

    await expect(
      service.createUploadIntent('u1', { contentType: 'image/png', sizeBytes: 2048 }),
    ).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE', httpStatus: 413 });

    expect(media.createPending).not.toHaveBeenCalled();
    expect(storage.presignPut).not.toHaveBeenCalled();
  });

  it('создаёт PENDING-файл и подписывает PUT под тип и TTL из конфига', async () => {
    const { service, media, storage } = build();

    const intent = await service.createUploadIntent('u1', {
      contentType: 'image/png',
      sizeBytes: 512,
    });

    const pending = (media.createPending as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as { storageKey: string; purpose: string };
    expect(pending.purpose).toBe('PRODUCT');
    expect(pending.storageKey).toMatch(/^media\/source\/[0-9a-f-]{36}$/);
    expect(storage.presignPut).toHaveBeenCalledWith(pending.storageKey, {
      contentType: 'image/png',
      expiresInSeconds: 600,
    });
    expect(intent).toMatchObject({ mediaId: 'media-1', maxBytes: 1024 });
    expect(intent.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('не раскрывает чужой файл: 404 как для несуществующего', async () => {
    const { service, storage } = build({
      media: { findById: vi.fn(async () => asset({ ownerUserId: 'someone-else' })) },
    });

    await expect(service.completeUpload('u1', 'media-1')).rejects.toMatchObject({
      code: 'MEDIA_NOT_FOUND',
      httpStatus: 404,
    });
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('повторный complete готового файла идемпотентен и не трогает хранилище', async () => {
    const { service, storage, media } = build();

    const completed = await service.completeUpload('u1', 'media-1');

    expect(completed).toEqual({
      id: 'media-1',
      status: 'READY',
      width: 2000,
      height: 1000,
      urls: {
        full: 'https://media.test/media/public/media-1/full.webp',
        card: 'https://media.test/media/public/media-1/card.webp',
        thumb: 'https://media.test/media/public/media-1/thumb.webp',
      },
    });
    expect(storage.get).not.toHaveBeenCalled();
    expect(media.markReady).not.toHaveBeenCalled();
  });

  it('обрабатывает файл: три производные, READY, исходник удалён', async () => {
    const { service, storage, media } = build({
      media: {
        findById: vi.fn(async () =>
          asset({ status: 'PENDING', derivatives: [], width: null, height: null }),
        ),
      },
    });

    const completed = await service.completeUpload('u1', 'media-1');

    expect(storage.put).toHaveBeenCalledTimes(3);
    expect(storage.put).toHaveBeenCalledWith('media/public/media-1/full.webp', {
      body: Buffer.from('full'),
      contentType: 'image/webp',
    });

    const finalize = (media.markReady as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as {
      checksumSha256: string;
      derivatives: Array<{ kind: string; storageKey: string }>;
    };
    expect(finalize.checksumSha256).toBe('a'.repeat(64));
    expect(finalize.derivatives.map((item) => [item.kind, item.storageKey])).toEqual([
      ['full', 'media/public/media-1/full.webp'],
      ['card', 'media/public/media-1/card.webp'],
      ['thumb', 'media/public/media-1/thumb.webp'],
    ]);
    // Исходник с EXIF не раздаётся: после READY он удаляется.
    expect(storage.delete).toHaveBeenCalledWith('media/source/source-1');
    expect(completed.status).toBe('READY');
  });

  it('помечает FAILED, если изображение не читается', async () => {
    const error = Object.assign(new Error('bad image'), {
      code: 'MEDIA_INVALID_IMAGE',
      httpStatus: 422,
    });
    const { service, media } = build({
      media: { findById: vi.fn(async () => asset({ status: 'PENDING', derivatives: [] })) },
      images: {
        process: vi.fn(async () => {
          throw error;
        }),
      },
    });

    await expect(service.completeUpload('u1', 'media-1')).rejects.toBe(error);
    expect(media.markFailed).toHaveBeenCalledWith('media-1');
  });

  it('отклоняет слишком большой объект в хранилище и удаляет его', async () => {
    const { service, media, storage } = build({
      media: { findById: vi.fn(async () => asset({ status: 'PENDING', derivatives: [] })) },
      storage: { head: vi.fn(async () => ({ sizeBytes: 4096 })) },
    });

    await expect(service.completeUpload('u1', 'media-1')).rejects.toMatchObject({
      code: 'MEDIA_TOO_LARGE',
      httpStatus: 413,
    });
    expect(storage.delete).toHaveBeenCalledWith('media/source/source-1');
    expect(media.markFailed).toHaveBeenCalledWith('media-1');
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('сообщает MEDIA_UPLOAD_MISSING, если файл не дошёл до хранилища', async () => {
    const { service, media } = build({
      media: { findById: vi.fn(async () => asset({ status: 'PENDING', derivatives: [] })) },
      storage: { head: vi.fn(async () => null) },
    });

    await expect(service.completeUpload('u1', 'media-1')).rejects.toMatchObject({
      code: 'MEDIA_UPLOAD_MISSING',
      httpStatus: 422,
    });
    expect(media.markFailed).not.toHaveBeenCalled();
  });

  it('assertAttachable: чужой — 404, неготовый — 422, готовый — ок', async () => {
    const foreign = build({
      media: { findByIds: vi.fn(async () => [asset({ ownerUserId: 'u2' })]) },
    });
    await expect(foreign.service.assertAttachable('u1', ['media-1'])).rejects.toMatchObject({
      code: 'MEDIA_NOT_FOUND',
    });

    const pending = build({
      media: { findByIds: vi.fn(async () => [asset({ status: 'PENDING' })]) },
    });
    await expect(pending.service.assertAttachable('u1', ['media-1'])).rejects.toMatchObject({
      code: 'MEDIA_NOT_READY',
      httpStatus: 422,
    });

    const ready = build();
    await expect(ready.service.assertAttachable('u1', ['media-1'])).resolves.toBeUndefined();
  });

  it('syncProductMedia проверяет владение и синхронизирует использования', async () => {
    const { service, media } = build();

    await service.syncProductMedia('u1', 'product-1', ['media-1', 'media-1']);

    expect(media.findByIds).toHaveBeenCalledWith(['media-1']);
    expect(media.syncUsages).toHaveBeenCalledWith('u1', 'PRODUCT', 'product-1', ['media-1']);
  });

  it('delete удаляет объекты и помечает файл DELETED', async () => {
    const { service, media, storage } = build();

    await service.delete('u1', 'media-1');

    expect(media.countUsages).toHaveBeenCalledWith('media-1');
    expect(storage.delete).toHaveBeenCalledWith('media/source/source-1');
    expect(storage.delete).toHaveBeenCalledWith('media/public/media-1/full.webp');
    expect(media.markDeleted).toHaveBeenCalledWith('media-1');
  });

  it('delete не удаляет файл, привязанный к товару', async () => {
    const { service, media, storage } = build({
      media: { countUsages: vi.fn(async () => 1) },
    });

    await expect(service.delete('u1', 'media-1')).rejects.toMatchObject({
      code: 'MEDIA_IN_USE',
      httpStatus: 409,
    });
    expect(storage.delete).not.toHaveBeenCalled();
    expect(media.markDeleted).not.toHaveBeenCalled();
  });

  it('delete идемпотентен для уже удалённого файла', async () => {
    const { service, media, storage } = build({
      media: { findById: vi.fn(async () => asset({ status: 'DELETED' })) },
    });

    await expect(service.delete('u1', 'media-1')).resolves.toBeUndefined();
    expect(storage.delete).not.toHaveBeenCalled();
    expect(media.markDeleted).not.toHaveBeenCalled();
  });

  it('cleanupOrphans удаляет незавершённые и осиротевшие файлы', async () => {
    const { service, media, storage } = build({
      media: {
        findPendingCleanupIds: vi.fn(async () => ['pending-1']),
        findOrphanReadyIds: vi.fn(async () => ['ready-1']),
        findById: vi.fn(async (id: string) =>
          asset({
            id,
            storageKey: `media/source/${id}`,
            status: id === 'pending-1' ? 'PENDING' : 'READY',
            derivatives: id === 'pending-1' ? [] : asset().derivatives,
          }),
        ),
        countUsages: vi.fn(async () => 0),
      },
    });

    const result = await service.cleanupOrphans({
      pendingBefore: new Date(),
      readyBefore: new Date(),
      limit: 10,
    });

    expect(result).toEqual({ pending: 1, ready: 1 });
    expect(storage.delete).toHaveBeenCalledWith('media/source/pending-1');
    expect(storage.delete).toHaveBeenCalledWith('media/source/ready-1');
    expect(media.markDeleted).toHaveBeenCalledWith('pending-1');
    expect(media.markDeleted).toHaveBeenCalledWith('ready-1');
  });

  it('getPublicUrls возвращает только READY и все три проекции', async () => {
    const { service } = build({
      media: {
        findByIds: vi.fn(async () => [
          asset(),
          asset({ id: 'media-2', status: 'PENDING', derivatives: [] }),
        ]),
      },
    });

    const urls = await service.getPublicUrls(['media-1', 'media-2']);

    expect([...urls.entries()]).toEqual([
      [
        'media-1',
        {
          full: 'https://media.test/media/public/media-1/full.webp',
          card: 'https://media.test/media/public/media-1/card.webp',
          thumb: 'https://media.test/media/public/media-1/thumb.webp',
        },
      ],
    ]);
  });
});
