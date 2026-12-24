import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const LOCAL_SECRET = 'local-media-secret-0123456789abcdef';
const MAX_BYTES = 1_048_576;
const PUBLIC_ORIGIN = 'http://localhost:3000';

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let owner: Agent;
let rootDir = '';
const accountIds: string[] = [];

const ENV_KEYS = [
  'MEDIA_STORAGE',
  'MEDIA_LOCAL_DIR',
  'MEDIA_LOCAL_SECRET',
  'MEDIA_MAX_BYTES',
  'APP_PUBLIC_URL',
] as const;

function captureEnv(): Record<string, string | undefined> {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(previous: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    const value = previous[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

async function png(width = 64, height = 48): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .png()
    .toBuffer();
}

function uploadTarget(uploadUrl: string): string {
  const url = new URL(uploadUrl);
  return `${url.pathname}${url.search}`;
}

describe('Медиа без S3: локальное хранилище', () => {
  const previousEnv = captureEnv();

  beforeAll(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'art-shop-media-e2e-'));
    process.env.MEDIA_STORAGE = 'local';
    process.env.MEDIA_LOCAL_DIR = rootDir;
    process.env.MEDIA_LOCAL_SECRET = LOCAL_SECRET;
    process.env.MEDIA_MAX_BYTES = String(MAX_BYTES);
    process.env.APP_PUBLIC_URL = PUBLIC_ORIGIN;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
    owner = request.agent(server);

    const session = await registerUser(owner, `e2e-local-media${suffix}@example.com`);
    accountIds.push(session.userId);
  });

  afterAll(async () => {
    restoreEnv(previousEnv);

    await prisma.mediaAsset.deleteMany({ where: { ownerUserId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
    await rm(rootDir, { recursive: true, force: true });
  });

  it('файл грузится по подписанной ссылке и раздаётся как webp', async () => {
    const bytes = await png();
    const intent = await owner
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: bytes.length })
      .expect(201);
    expect(intent.body.uploadUrl.startsWith(`${PUBLIC_ORIGIN}/api/media/local-upload?`)).toBe(true);

    await request(server)
      .put(uploadTarget(intent.body.uploadUrl))
      .set('content-type', 'image/png')
      .send(bytes)
      .expect(204);

    const completed = await owner.post(`/api/media/${intent.body.mediaId}/complete`).expect(201);
    expect(completed.body).toMatchObject({ status: 'READY', width: 64, height: 48 });
    expect(completed.body.urls.thumb).toBe(
      `${PUBLIC_ORIGIN}/api/media/files/media/public/${completed.body.id}/thumb.webp`,
    );

    const thumbPath = uploadTarget(completed.body.urls.thumb);
    const file = await request(server).get(thumbPath).expect(200);
    expect(file.headers['content-type']).toBe('image/webp');
    expect(file.headers['cache-control']).toContain('immutable');
    expect(file.body.length).toBeGreaterThan(0);
  });

  it('ссылка не принимает другой content-type и битую подпись', async () => {
    const bytes = await png(16, 16);
    const intent = await owner
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: bytes.length })
      .expect(201);

    const wrongType = await request(server)
      .put(uploadTarget(intent.body.uploadUrl))
      .set('content-type', 'image/jpeg')
      .send(bytes)
      .expect(403);
    expect(wrongType.body.code).toBe('MEDIA_UPLOAD_INVALID');

    const broken = new URL(intent.body.uploadUrl);
    broken.searchParams.set('sig', 'f'.repeat(64));
    const brokenSignature = await request(server)
      .put(uploadTarget(broken.toString()))
      .set('content-type', 'image/png')
      .send(bytes)
      .expect(403);
    expect(brokenSignature.body.code).toBe('MEDIA_UPLOAD_INVALID');

    const missing = await owner
      .post(`/api/media/${intent.body.mediaId}/complete`)
      .expect(422);
    expect(missing.body.code).toBe('MEDIA_UPLOAD_MISSING');
  });

  it('файл больше лимита отклоняется на загрузке', async () => {
    const intent = await owner
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: 1000 })
      .expect(201);

    const oversized = await request(server)
      .put(uploadTarget(intent.body.uploadUrl))
      .set('content-type', 'image/png')
      .send(Buffer.alloc(MAX_BYTES + 1024, 1))
      .expect(413);
    expect(oversized.body.code).toBe('MEDIA_TOO_LARGE');
  });

  it('неизвестный файл в раздаче — 404', async () => {
    const response = await request(server)
      .get('/api/media/files/media/public/unknown/full.webp')
      .expect(404);
    expect(response.body.code).toBe('MEDIA_NOT_FOUND');
  });
});
