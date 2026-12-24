import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalDiskObjectStorage } from './local-disk-object-storage.js';

const SECRET = 'local-media-secret-0123456789abcdef';
const UPLOAD_URL = 'http://localhost:3000/api/media/local-upload';
const PUBLIC_URL = 'http://localhost:3000/api/media/files';

describe('LocalDiskObjectStorage', () => {
  let rootDir: string;
  let storage: LocalDiskObjectStorage;

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'art-shop-media-'));
    storage = new LocalDiskObjectStorage({
      rootDir,
      uploadUrl: UPLOAD_URL,
      publicBaseUrl: PUBLIC_URL,
      secret: SECRET,
      maxBytes: 1024,
    });
  });

  afterEach(async () => {
    vi.useRealTimers();
    await rm(rootDir, { recursive: true, force: true });
  });

  it('presignPut возвращает подписанную ссылку на API, по которой файл принимается', async () => {
    const key = 'media/source/abc';
    const signed = new URL(
      await storage.presignPut(key, { contentType: 'image/png', expiresInSeconds: 600 }),
    );

    expect(`${signed.origin}${signed.pathname}`).toBe(UPLOAD_URL);
    expect(signed.searchParams.get('ct')).toBe('image/png');

    await storage.acceptUpload({
      key,
      contentType: 'image/png',
      expiresAt: Number(signed.searchParams.get('exp')),
      signature: signed.searchParams.get('sig') ?? '',
      body: Buffer.from('png'),
    });

    expect(await storage.head(key)).toEqual({ sizeBytes: 3 });
    expect((await storage.get(key)).body.toString()).toBe('png');
  });

  it('отклоняет чужую подпись, другой content-type и истёкший срок', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const key = 'media/source/abc';
    const signed = new URL(
      await storage.presignPut(key, { contentType: 'image/png', expiresInSeconds: 10 }),
    );
    const valid = {
      key,
      contentType: 'image/png',
      expiresAt: Number(signed.searchParams.get('exp')),
      signature: signed.searchParams.get('sig') ?? '',
      body: Buffer.from('png'),
    };

    await expect(storage.acceptUpload({ ...valid, signature: 'f'.repeat(64) })).rejects.toMatchObject(
      { code: 'MEDIA_UPLOAD_INVALID' },
    );
    await expect(storage.acceptUpload({ ...valid, contentType: 'image/jpeg' })).rejects.toMatchObject(
      { code: 'MEDIA_UPLOAD_INVALID' },
    );

    vi.setSystemTime(new Date('2026-01-01T00:01:00Z'));
    await expect(storage.acceptUpload(valid)).rejects.toMatchObject({ code: 'MEDIA_UPLOAD_INVALID' });
    expect(await storage.head(key)).toBeNull();
  });

  it('не принимает файл больше лимита', async () => {
    const key = 'media/source/big';
    const signed = new URL(
      await storage.presignPut(key, { contentType: 'image/png', expiresInSeconds: 600 }),
    );

    await expect(
      storage.acceptUpload({
        key,
        contentType: 'image/png',
        expiresAt: Number(signed.searchParams.get('exp')),
        signature: signed.searchParams.get('sig') ?? '',
        body: Buffer.alloc(2048),
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE' });
  });

  it('не даёт выйти за корень хранилища', async () => {
    await expect(storage.get('../outside.txt')).rejects.toMatchObject({ code: 'MEDIA_NOT_FOUND' });
    expect(await storage.readFile('media/../../outside.txt')).toBeNull();
  });

  it('собирает публичный адрес, удаляет файл и сообщает об отсутствии', async () => {
    const key = 'media/public/id/thumb.webp';
    await storage.put(key, { body: Buffer.from('webp'), contentType: 'image/webp' });

    expect(storage.publicUrl(key)).toBe(`${PUBLIC_URL}/${key}`);
    expect(await storage.readFile(key)).toMatchObject({ contentType: 'image/webp' });
    await storage.delete(key);
    expect(await storage.head(key)).toBeNull();
    expect(await storage.readFile(key)).toBeNull();
  });
});
