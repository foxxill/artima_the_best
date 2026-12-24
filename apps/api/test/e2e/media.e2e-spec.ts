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
import { approveShop, registerUser } from '../support/auth.js';
import { InMemoryObjectStorage } from '../support/in-memory-object-storage.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;

type Agent = ReturnType<typeof request.agent>;

interface CompletedMedia {
  readonly id: string;
  readonly status: string;
  readonly width: number;
  readonly height: number;
  readonly urls: { readonly full: string; readonly card: string; readonly thumb: string };
}

let app: INestApplication;
let prisma: PrismaService;
let storage: InMemoryObjectStorage;
let server: Server;

let seller1: Agent;
let seller2: Agent;
let buyer: Agent;
const shop1 = { id: '', slug: `e2e-media-shop1${suffix}` };
const shop2 = { id: '', slug: `e2e-media-shop2${suffix}` };
const accountIds: string[] = [];
const shopIds: string[] = [];
let categoryId = '';
let productId = '';

async function loginSeller(agent: Agent, email: string, slug: string): Promise<string> {
  const session = await registerUser(agent, email);
  const shop = await agent.post('/api/shops').send({ name: `Медиа ${slug}`, slug }).expect(201);
  await approveShop(app, shop.body.shop.id);

  accountIds.push(session.userId);
  shopIds.push(shop.body.shop.id);
  return shop.body.shop.id;
}

async function uploadImage(agent: Agent, bytes: Buffer): Promise<CompletedMedia> {
  const intent = await agent
    .post('/api/media/uploads')
    .send({ contentType: 'image/png', sizeBytes: bytes.length })
    .expect(201);

  storage.objects.set(InMemoryObjectStorage.keyFromUploadUrl(intent.body.uploadUrl), {
    body: bytes,
    contentType: 'image/png',
  });

  const completed = await agent.post(`/api/media/${intent.body.mediaId}/complete`).expect(201);
  return completed.body as CompletedMedia;
}

async function productBody(extra: Record<string, unknown>) {
  return {
    categoryId,
    slug: `pled-media${suffix}`,
    title: 'Плед с фотографиями',
    description: 'Тёплый плед крупной вязки из шерсти мериноса',
    materials: ['шерсть'],
    tags: ['уют'],
    variants: [{ title: 'Серый', priceMinor: 300_000, stockQty: 2 }],
    ...extra,
  };
}

async function png(width = 640, height = 480): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 30, g: 90, b: 200 } },
  })
    .png()
    .toBuffer();
}

describe('Этап 2.3: загрузка файлов и галерея товара', () => {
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

    const category = await prisma.category.create({
      data: {
        slug: `e2e-media-cat${suffix}`,
        name: 'E2E медиа',
        path: `/e2e-media-cat${suffix}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller1 = request.agent(server);
    seller2 = request.agent(server);
    buyer = request.agent(server);

    shop1.id = await loginSeller(seller1, `e2e-media-seller1${suffix}@example.com`, shop1.slug);
    shop2.id = await loginSeller(seller2, `e2e-media-seller2${suffix}@example.com`, shop2.slug);

    const buyerLogin = await registerUser(buyer, `e2e-media-buyer${suffix}@example.com`);
    accountIds.push(buyerLogin.userId);
  });

  afterAll(async () => {
    if (productId) {
      await prisma.embeddingJob.deleteMany({ where: { productId } });
      await prisma.productSearchDoc.deleteMany({ where: { productId } });
      await prisma.productEmbedding.deleteMany({ where: { productId } });
    }
    await prisma.product.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.mediaAsset.deleteMany({ where: { ownerUserId: { in: accountIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('гость не может начать загрузку', async () => {
    const response = await request(server)
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: 100 })
      .expect(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('неподдерживаемый тип отклоняется до выдачи URL', async () => {
    const response = await seller1
      .post('/api/media/uploads')
      .send({ contentType: 'image/svg+xml', sizeBytes: 100 })
      .expect(422);
    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('загрузка и подтверждение дают READY, три webp-файла и удалённый исходник', async () => {
    const intent = await seller1
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: 512 })
      .expect(201);
    expect(intent.body.mediaId).toBeTruthy();
    expect(intent.body.maxBytes).toBeGreaterThan(0);

    const sourceKey = InMemoryObjectStorage.keyFromUploadUrl(intent.body.uploadUrl);
    expect(sourceKey).toMatch(/^media\/source\//);

    storage.objects.set(sourceKey, { body: await png(), contentType: 'image/png' });

    const completed = await seller1
      .post(`/api/media/${intent.body.mediaId}/complete`)
      .expect(201);
    expect(completed.body).toMatchObject({ status: 'READY', width: 640, height: 480 });
    expect(completed.body.urls.full).toContain(
      `/media/public/${intent.body.mediaId}/full.webp`,
    );

    const asset = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: intent.body.mediaId },
      include: { derivatives: true },
    });
    expect(asset.mimeType).toBe('image/webp');
    expect(asset.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(asset.derivatives.map((derivative) => derivative.kind).sort()).toEqual([
      'card',
      'full',
      'thumb',
    ]);
    // Исходник с EXIF не должен оставаться в хранилище.
    expect(storage.has(sourceKey)).toBe(false);
  });

  it('товар принимает файлы и внешние ссылки: порядок, обложка, проекция', async () => {
    const media = await uploadImage(seller1, await png(800, 600));
    const external = 'https://example.com/external-photo.png';

    const created = await seller1
      .post('/api/seller/products')
      .send(await productBody({ imageMediaIds: [media.id], imageUrls: [external] }))
      .expect(201);

    productId = created.body.id;
    expect(created.body.imageUrls).toEqual([media.urls.full, external]);

    const rows = await prisma.productImage.findMany({
      where: { productId },
      orderBy: { position: 'asc' },
    });
    expect(
      rows.map((row) => [row.position, row.isCover, row.mediaId, row.externalUrl]),
    ).toEqual([
      [0, true, media.id, null],
      [1, false, null, external],
    ]);

    const card = await request(server)
      .get(`/api/shops/${shop1.slug}/products/pled-media${suffix}`)
      .expect(404);
    expect(card.body.code).toBe('PRODUCT_NOT_FOUND');

    // Публикация не должна ломать проекцию галереи.
    await seller1.post(`/api/seller/products/${productId}/publish`).expect(201);

    const publishedCard = await request(server)
      .get(`/api/shops/${shop1.slug}/products/pled-media${suffix}`)
      .expect(200);
    expect(publishedCard.body.imageUrls).toEqual([media.urls.full, external]);

    const listing = await request(server)
      .get(`/api/products?category=e2e-media-cat${suffix}&limit=48`)
      .expect(200);
    const item = listing.body.items.find((row: { id: string }) => row.id === productId);
    expect(item?.imageUrls).toEqual([media.urls.card, external]);
    expect(item?.imageThumbUrls).toEqual([media.urls.thumb, external]);
  });

  it('удаление медиа: привязанный файл 409, после отсоединения 204', async () => {
    const media = await uploadImage(seller1, await png());

    await seller1
      .patch(`/api/seller/products/${productId}`)
      .send({ imageMediaIds: [media.id] })
      .expect(200);

    const inUse = await seller1.delete(`/api/media/${media.id}`).expect(409);
    expect(inUse.body.code).toBe('MEDIA_IN_USE');

    await seller1
      .patch(`/api/seller/products/${productId}`)
      .send({ imageUrls: ['https://example.com/only-photo.png'] })
      .expect(200);

    await seller1.delete(`/api/media/${media.id}`).expect(204);
    await seller1.delete(`/api/media/${media.id}`).expect(204);

    const foreign = await seller2.delete(`/api/media/${media.id}`).expect(404);
    expect(foreign.body.code).toBe('MEDIA_NOT_FOUND');
  });

  it('правка галереи заменяет её целиком', async () => {
    const replacement = 'https://example.com/only-photo.png';

    const updated = await seller1
      .patch(`/api/seller/products/${productId}`)
      .send({ imageUrls: [replacement] })
      .expect(200);

    expect(updated.body.imageUrls).toEqual([replacement]);

    const rows = await prisma.productImage.findMany({ where: { productId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      externalUrl: replacement,
      mediaId: null,
      isCover: true,
      position: 0,
    });
  });

  it('чужой файл нельзя привязать: 404 и товар не создаётся', async () => {
    const foreignMedia = await uploadImage(seller1, await png(320, 240));
    const before = await prisma.product.count({ where: { shopId: shop2.id } });

    const response = await seller2
      .post('/api/seller/products')
      .send(
        await productBody({ slug: `foreign${suffix}`, imageMediaIds: [foreignMedia.id] }),
      )
      .expect(404);
    expect(response.body.code).toBe('MEDIA_NOT_FOUND');

    expect(await prisma.product.count({ where: { shopId: shop2.id } })).toBe(before);
  });

  it('незавершённый файл нельзя привязать: 422 MEDIA_NOT_READY', async () => {
    const intent = await seller1
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: 100 })
      .expect(201);

    const response = await seller1
      .post('/api/seller/products')
      .send(
        await productBody({
          slug: `pending${suffix}`,
          imageMediaIds: [intent.body.mediaId],
        }),
      )
      .expect(422);
    expect(response.body.code).toBe('MEDIA_NOT_READY');
  });

  it('чужой и неизвестный файл в complete — 404', async () => {
    const media = await uploadImage(seller1, await png(320, 240));

    const foreign = await seller2.post(`/api/media/${media.id}/complete`).expect(404);
    expect(foreign.body.code).toBe('MEDIA_NOT_FOUND');

    const unknown = await seller1.post('/api/media/does-not-exist/complete').expect(404);
    expect(unknown.body.code).toBe('MEDIA_NOT_FOUND');
  });

  it('файл больше лимита отклоняется и удаляется из хранилища', async () => {
    const intent = await seller1
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: 512 })
      .expect(201);

    const sourceKey = InMemoryObjectStorage.keyFromUploadUrl(intent.body.uploadUrl);
    storage.objects.set(sourceKey, {
      body: Buffer.alloc(11 * 1024 * 1024, 1),
      contentType: 'image/png',
    });

    const response = await seller1
      .post(`/api/media/${intent.body.mediaId}/complete`)
      .expect(413);
    expect(response.body.code).toBe('MEDIA_TOO_LARGE');
    expect(storage.has(sourceKey)).toBe(false);

    const asset = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: intent.body.mediaId },
    });
    expect(asset.status).toBe('FAILED');
  });
});
