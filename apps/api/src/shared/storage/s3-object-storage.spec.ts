import { describe, expect, it } from 'vitest';
import { loadConfig } from '../kernel/config/index.js';
import { S3ObjectStorage } from './s3-object-storage.js';

const baseEnv = {
  NODE_ENV: 'test',
  APP_PUBLIC_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://localhost:5432/test',
  AUTH_DEV_JWT_SECRET: 'a'.repeat(32),
} satisfies NodeJS.ProcessEnv;

const configured = loadConfig({
  ...baseEnv,
  S3_ENDPOINT: 'http://localhost:9000',
  S3_BUCKET: 'art-shop',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
  MEDIA_PUBLIC_BASE_URL: 'http://localhost:9000/art-shop',
});

describe('S3ObjectStorage', () => {
  it('подписывает PUT на path-style URL MinIO и кладёт TTL в подпись', async () => {
    const storage = new S3ObjectStorage(configured);

    const url = await storage.presignPut('media/source/x', {
      contentType: 'image/png',
      expiresInSeconds: 600,
    });

    const parsed = new URL(url);
    expect(parsed.origin).toBe('http://localhost:9000');
    expect(parsed.pathname).toBe('/art-shop/media/source/x');
    expect(parsed.searchParams.get('X-Amz-Signature')).toBeTruthy();
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('600');
  });

  it('собирает публичный URL из MEDIA_PUBLIC_BASE_URL, не раскрывая бакет дважды', () => {
    const storage = new S3ObjectStorage(configured);

    expect(storage.publicUrl('media/public/x/full.webp')).toBe(
      'http://localhost:9000/art-shop/media/public/x/full.webp',
    );
  });

  it('без настроек хранилища отвечает 503 MEDIA_UNAVAILABLE, а не падает на старте', async () => {
    const storage = new S3ObjectStorage(loadConfig(baseEnv));

    await expect(
      storage.presignPut('media/source/x', { contentType: 'image/png', expiresInSeconds: 60 }),
    ).rejects.toMatchObject({ code: 'MEDIA_UNAVAILABLE', httpStatus: 503 });
    await expect(storage.head('media/source/x')).rejects.toMatchObject({
      code: 'MEDIA_UNAVAILABLE',
    });
  });
});
