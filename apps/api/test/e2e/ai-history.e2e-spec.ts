import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { ObjectStorage } from '../../src/shared/kernel/storage/object-storage.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { InMemoryObjectStorage } from '../support/in-memory-object-storage.js';
import { registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const buyerEmail = `e2e-ai-buyer${suffix}@example.com`;
const brandEmail = `e2e-ai-brand${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface AiHistoryResponse {
  readonly items: readonly {
    readonly id: string;
    readonly kind: 'QUERY' | 'IMAGE';
    readonly query?: string;
    readonly refId?: string;
  }[];
  readonly aiTrainingOptIn: boolean;
  readonly retentionDays: { readonly queries: number; readonly images: number };
}

let app: INestApplication;
let prisma: PrismaService;
let storage: InMemoryObjectStorage;
let server: Server;
let buyer: Agent;
let brand: Agent;
let startedAt = new Date();
const accountIds: string[] = [];
const mediaIds: string[] = [];

async function png(): Promise<Buffer> {
  return sharp({
    create: { width: 320, height: 240, channels: 3, background: { r: 30, g: 60, b: 200 } },
  })
    .png()
    .toBuffer();
}

/** Двухфазная загрузка референса: intent → PUT в хранилище → mediaId. */
async function uploadReference(agent: Agent, bytes: Buffer): Promise<string> {
  const intent = await agent
    .post('/api/media/uploads')
    .send({ contentType: 'image/png', sizeBytes: bytes.length, purpose: 'SEARCH_REFERENCE' })
    .expect(201);
  storage.objects.set(InMemoryObjectStorage.keyFromUploadUrl(intent.body.uploadUrl), {
    body: bytes,
    contentType: 'image/png',
  });
  mediaIds.push(intent.body.mediaId as string);
  return intent.body.mediaId as string;
}

describe('Этап 5.4: история AI и приватность', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ObjectStorage)
      .useClass(InMemoryObjectStorage)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    storage = app.get(ObjectStorage) as InMemoryObjectStorage;
    server = app.getHttpServer() as Server;
    startedAt = new Date();

    buyer = request.agent(server);
    brand = request.agent(server);
    const buyerSession = await registerUser(buyer, buyerEmail);
    const brandSession = await registerUser(brand, brandEmail);
    accountIds.push(buyerSession.userId, brandSession.userId);
    await prisma.accountRole.create({ data: { accountId: brandSession.userId, role: 'SELLER' } });
  });

  afterAll(async () => {
    await prisma.imageReference.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.mediaUsage.deleteMany({ where: { ownerType: 'SEARCH_REFERENCE' } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: mediaIds } } });
    await prisma.searchQuery.deleteMany({ where: { createdAt: { gte: startedAt } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('гостю история AI недоступна — 401', async () => {
    const response = await request(server).get('/api/me/ai-history').expect(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('история собирает запросы и референсы, opt-in по умолчанию выключен', async () => {
    await buyer.get(`/api/search?q=${encodeURIComponent('синяя ваза')}`).expect(200);
    const mediaId = await uploadReference(buyer, await png());
    const reference = await buyer.post('/api/search/image').send({ mediaId }).expect(201);

    const history = await buyer.get('/api/me/ai-history').expect(200);
    const body = history.body as AiHistoryResponse;

    expect(body.aiTrainingOptIn).toBe(false);
    expect(body.retentionDays).toEqual({ queries: 180, images: 180 });
    expect(body.items.some((item) => item.kind === 'QUERY' && item.query === 'синяя ваза')).toBe(
      true,
    );
    expect(
      body.items.some((item) => item.kind === 'IMAGE' && item.refId === reference.body.refId),
    ).toBe(true);
  });

  it('согласие на обучение включается явно и сохраняется', async () => {
    const updated = await buyer
      .patch('/api/me/privacy/ai-training')
      .send({ optIn: true })
      .expect(200);
    expect(updated.body).toEqual({ aiTrainingOptIn: true });

    const account = await prisma.account.findUniqueOrThrow({ where: { id: accountIds[0]! } });
    expect(account.aiTrainingOptIn).toBe(true);

    const history = await buyer.get('/api/me/ai-history').expect(200);
    expect((history.body as AiHistoryResponse).aiTrainingOptIn).toBe(true);

    const invalid = await buyer.patch('/api/me/privacy/ai-training').send({}).expect(422);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
  });

  it('бренд не видит референсы покупателя', async () => {
    const mediaId = await uploadReference(buyer, await png());
    const reference = await buyer.post('/api/search/image').send({ mediaId }).expect(201);
    const refId = reference.body.refId as string;

    const denied = await brand.get(`/api/search/image/${refId}`).expect(404);
    expect(denied.body.code).toBe('IMAGE_REFERENCE_NOT_FOUND');

    const foreignDelete = await brand.delete(`/api/me/ai-history/${refId}`).expect(404);
    expect(foreignDelete.body.code).toBe('AI_HISTORY_NOT_FOUND');

    const stillThere = await prisma.imageReference.findUnique({ where: { id: refId } });
    expect(stillThere).not.toBeNull();
  });

  it('удаление элемента истории удаляет файл и вектор референса', async () => {
    const mediaId = await uploadReference(buyer, await png());
    const reference = await buyer.post('/api/search/image').send({ mediaId }).expect(201);
    const refId = reference.body.refId as string;

    await buyer.delete(`/api/me/ai-history/${refId}`).expect(204);

    expect(await prisma.imageReference.findUnique({ where: { id: refId } })).toBeNull();
    const asset = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
    expect(asset.status).toBe('DELETED');
    expect([...storage.objects.keys()].some((key) => key.includes(mediaId))).toBe(false);
    await buyer.get(`/api/search/image/${refId}`).expect(404);
  });

  it('удаление всей истории убирает запросы, референсы и файлы', async () => {
    const mediaId = await uploadReference(buyer, await png());
    await buyer.post('/api/search/image').send({ mediaId }).expect(201);
    await buyer.get(`/api/search?q=${encodeURIComponent('керамика')}`).expect(200);

    await buyer.delete('/api/me/ai-history').expect(204);

    const history = await buyer.get('/api/me/ai-history').expect(200);
    expect((history.body as AiHistoryResponse).items).toEqual([]);
    expect(await prisma.imageReference.count({ where: { userId: accountIds[0]! } })).toBe(0);
    expect(await prisma.searchQuery.count({ where: { userId: accountIds[0]! } })).toBe(0);
    const asset = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
    expect(asset.status).toBe('DELETED');
    expect([...storage.objects.keys()].some((key) => key.includes(mediaId))).toBe(false);
  });
});
