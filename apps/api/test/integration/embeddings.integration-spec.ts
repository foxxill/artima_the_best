import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import {
  EmbeddingProvider,
  EmbeddingQueue,
  EmbeddingWorker,
} from '../../src/modules/search/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';
import { FakeEmbeddingProvider } from '../support/fake-embedding-provider.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-embed-${runId}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let worker: EmbeddingWorker;
let queue: EmbeddingQueue;
let provider: FakeEmbeddingProvider;
let seller: Agent;

let categoryId = '';
let shopId = '';
const accountIds: string[] = [];
const productIds: string[] = [];

async function loginSeller(email: string, slug: string): Promise<void> {
  seller = request.agent(server);
  const session = await registerUser(seller, email);
  accountIds.push(session.userId);
  const shop = await seller
    .post('/api/shops')
    .send({ name: `Векторы ${slug}`, slug })
    .expect(201);
  shopId = shop.body.shop.id;
  await approveShop(app, shopId);
}

async function createProduct(
  slug: string,
  title = 'Плед для векторов',
): Promise<{ id: string; variantId: string }> {
  const created = await seller
    .post('/api/seller/products')
    .send({
      categoryId,
      slug,
      title,
      description: 'Тёплый плед крупной вязки из шерсти мериноса',
      materials: ['шерсть'],
      tags: ['уют'],
      variants: [{ title: 'Серый 130x170', priceMinor: 450_000, stockQty: 3 }],
    })
    .expect(201);

  productIds.push(created.body.id);
  return { id: created.body.id, variantId: created.body.variants[0].id };
}

async function publish(productId: string): Promise<void> {
  await seller.post(`/api/seller/products/${productId}/publish`).expect(201);
}

function jobKey(productId: string): string {
  return `text:${productId}`;
}

async function job(productId: string) {
  return prisma.embeddingJob.findUnique({ where: { dedupeKey: jobKey(productId) } });
}

async function doc(productId: string) {
  return prisma.productSearchDoc.findUnique({ where: { productId } });
}

describe('Этап 3: векторы — задача, воркер, проекция', () => {
  beforeAll(async () => {
    provider = new FakeEmbeddingProvider();

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmbeddingProvider)
      .useValue(provider)
      .compile();

    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
    worker = app.get(EmbeddingWorker);
    queue = app.get(EmbeddingQueue);

    const category = await prisma.category.create({
      data: {
        slug: categorySlug,
        name: 'E2E embeddings',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    await loginSeller(`e2e-embed-seller${suffix}@example.com`, `e2e-embed-shop${suffix}`);
  });

  afterAll(async () => {
    const ids = productIds;
    await prisma.stockMovement.deleteMany({ where: { variant: { productId: { in: ids } } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId: { in: ids } } } });
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: ids } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: ids } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: ids } } });
    await prisma.productImage.deleteMany({ where: { productId: { in: ids } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: ids } } });
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app.close();
  });

  it('публикация ставит задачу в той же транзакции, воркер пишет документ и вектор', async () => {
    const { id } = await createProduct(`e2e-embed-pled${suffix}`);

    await publish(id);

    // Задача уже в БД сразу после ответа: она коммитится вместе с товаром.
    expect((await job(id))?.status).toBe('PENDING');

    const callsBefore = provider.calls.length;
    await worker.runOnce();

    const processed = await job(id);
    expect(processed?.status, JSON.stringify(processed)).toBe('DONE');
    expect(provider.calls).toHaveLength(callsBefore + 1);

    const saved = await doc(id);
    expect(saved?.document).toContain('Плед для векторов.');
    expect(saved?.document).toContain('Категория: E2E embeddings.');
    expect(saved?.document).toContain('Материалы: шерсть.');
    expect(saved?.document).not.toContain('450000');
    expect(saved?.sourceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(saved?.inStock).toBe(true);
    expect(saved?.isPublished).toBe(true);

    const rows = await prisma.$queryRaw<{ dims: number; hash: string; model: string }[]>`
      SELECT vector_dims("embedding") AS dims, "sourceHash" AS hash, "model" AS model
        FROM "search"."ProductEmbedding"
       WHERE "productId" = ${id}
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.dims).toBe(1024);
    expect(rows[0]?.model).toBe('fake-embed-5-fast');
    expect(rows[0]?.hash).toBe(saved?.sourceHash);
  });

  it('зависшая RUNNING-задача восстанавливается после рестарта', async () => {
    const { id } = await createProduct(`e2e-embed-recovery${suffix}`);
    await publish(id);

    await prisma.$executeRaw`
      UPDATE "search"."EmbeddingJob"
         SET "status" = 'RUNNING'::"search"."EmbeddingJobStatus",
             "updatedAt" = now() - interval '11 minutes'
       WHERE "dedupeKey" = ${jobKey(id)}
    `;

    expect(await worker.recoverStaleJobs()).toBeGreaterThanOrEqual(1);
    expect((await job(id))?.status).toBe('PENDING');

    await worker.runOnce();
    expect((await job(id))?.status).toBe('DONE');
  });

  it('повторный пересчёт не вызывает модель', async () => {
    const { id } = await createProduct(`e2e-embed-repeat${suffix}`);
    await publish(id);
    await worker.runOnce();

    const callsBefore = provider.calls.length;
    await queue.enqueue(id);
    await worker.runOnce();

    expect(provider.calls).toHaveLength(callsBefore);
    expect((await job(id))?.status).toBe('DONE');
  });

  it('правка цены не создаёт задачу и не зовёт модель, но обновляет проекцию', async () => {
    const { id, variantId } = await createProduct(`e2e-embed-price${suffix}`);
    await publish(id);
    await worker.runOnce();

    const callsBefore = provider.calls.length;

    await seller
      .patch(`/api/seller/products/${id}`)
      .send({
        variants: [
          { id: variantId, title: 'Серый 130x170', priceMinor: 500_000, attributes: {} },
        ],
      })
      .expect(200);

    expect((await prisma.product.findUnique({ where: { id } }))?.priceFromMinor).toBe(500_000);
    expect(await prisma.embeddingJob.count({ where: { productId: id } })).toBe(1);
    expect((await job(id))?.status).toBe('DONE');
    expect((await doc(id))?.priceFromMinor).toBe(500_000);

    await worker.runOnce();
    expect(provider.calls).toHaveLength(callsBefore);
  });

  it('правка названия варианта ставит задачу и пересчитывает документ', async () => {
    const { id, variantId } = await createProduct(`e2e-embed-title${suffix}`);
    await publish(id);
    await worker.runOnce();

    const callsBefore = provider.calls.length;

    await seller
      .patch(`/api/seller/products/${id}`)
      .send({
        variants: [{ id: variantId, title: 'Серый XL', priceMinor: 450_000, attributes: {} }],
      })
      .expect(200);

    expect((await job(id))?.status).toBe('PENDING');

    await worker.runOnce();

    expect(provider.calls).toHaveLength(callsBefore + 1);
    expect((await doc(id))?.document).toContain('Серый XL');
    expect((await job(id))?.status).toBe('DONE');
  });

  it('изменение остатка обновляет inStock без вызова модели', async () => {
    const { id, variantId } = await createProduct(`e2e-embed-stock${suffix}`);
    await publish(id);
    await worker.runOnce();

    const callsBefore = provider.calls.length;

    await seller
      .patch(`/api/seller/products/${id}/variants/${variantId}/stock`)
      .send({ stockQty: 0 })
      .expect(200);

    expect((await doc(id))?.inStock).toBe(false);
    expect(provider.calls).toHaveLength(callsBefore);
    expect(await prisma.embeddingJob.count({ where: { productId: id } })).toBe(1);

    const movements = await prisma.stockMovement.count({ where: { variantId } });
    expect(movements).toBe(1);
  });

  it('три правки подряд схлопываются в одну задачу', async () => {
    const { id, variantId } = await createProduct(`e2e-embed-dedupe${suffix}`);
    await publish(id);

    for (const title of ['Вариант A', 'Вариант B', 'Вариант C']) {
      await seller
        .patch(`/api/seller/products/${id}`)
        .send({ variants: [{ id: variantId, title, priceMinor: 450_000, attributes: {} }] })
        .expect(200);
    }

    expect(await prisma.embeddingJob.count({ where: { productId: id } })).toBe(1);
    expect((await job(id))?.status).toBe('PENDING');

    const callsBefore = provider.calls.length;
    await worker.runOnce();

    expect(provider.calls).toHaveLength(callsBefore + 1);
    expect((await doc(id))?.document).toContain('Вариант C');
  });

  it('пятая неудачная попытка переводит задачу в FAILED с текстом ошибки', async () => {
    const { id } = await createProduct(`e2e-embed-failed${suffix}`);
    await publish(id);

    await prisma.embeddingJob.update({
      where: { dedupeKey: jobKey(id) },
      data: { attempts: 4 },
    });

    provider.failure = new Error('AITUNNEL_DOWN');
    await worker.runOnce();

    const failed = await job(id);
    expect(failed?.status).toBe('FAILED');
    expect(failed?.lastError).toContain('AITUNNEL_DOWN');
    // Read-model пишется сразу, но вектора при сбое модели нет.
    expect((await doc(id))?.document).toContain('Плед для векторов');
    expect(await prisma.productEmbedding.count({ where: { productId: id } })).toBe(0);
  });

  it('неверная размерность от провайдера не пишет вектор', async () => {
    const { id } = await createProduct(`e2e-embed-dims${suffix}`);
    await publish(id);

    provider.responseDimensions = 3;
    await worker.runOnce();
    provider.responseDimensions = null;

    const retried = await job(id);
    expect(retried?.status).toBe('PENDING');
    expect(retried?.lastError).toContain('EMBEDDING_DIMENSION_MISMATCH');
    expect((await doc(id))?.document).toContain('Плед для векторов');
    expect(await prisma.productEmbedding.count({ where: { productId: id } })).toBe(0);
  });
});
