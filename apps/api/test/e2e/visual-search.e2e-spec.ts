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

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-visual-${runId}`;
const DIMENSIONS = 1024;
const MODEL = `e2e-visual-model${suffix}`;

type Agent = ReturnType<typeof request.agent>;

interface VisualSearchResponse {
  readonly refId: string;
  readonly status: string;
  readonly features: readonly { readonly code: string; readonly value: string }[];
  readonly items: readonly { readonly id: string; readonly shopId: string }[];
  readonly degraded: boolean;
  readonly expiresAt: string;
}

let app: INestApplication;
let prisma: PrismaService;
let storage: InMemoryObjectStorage;
let server: Server;

let categoryId = '';
const shopIds: string[] = [];
const productIds: string[] = [];
const referenceIds: string[] = [];
const mediaIds: string[] = [];
let sourceProductId = '';
let sourceShopId = '';
let ownProductIds: string[] = [];
let alternativeProductIds: string[] = [];

function basis(a: number, b: number): number[] {
  const vector = Array.from({ length: DIMENSIONS }, () => 0);
  vector[0] = a;
  vector[1] = b;
  return vector;
}

async function png(
  width: number,
  height: number,
  color: { readonly r: number; readonly g: number; readonly b: number },
): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } })
    .png()
    .toBuffer();
}

async function createShop(slug: string): Promise<string> {
  const shop = await prisma.shop.create({
    data: {
      ownerUserId: `owner-${slug}`,
      slug,
      name: `Мастерская ${slug}`,
      status: 'ACTIVE',
    },
  });
  shopIds.push(shop.id);
  return shop.id;
}

async function createProduct(input: {
  readonly shopId: string;
  readonly slug: string;
  readonly title: string;
  readonly document: string;
  readonly vector: number[];
}): Promise<string> {
  const product = await prisma.product.create({
    data: {
      shopId: input.shopId,
      categoryId,
      slug: input.slug,
      title: input.title,
      description: input.document,
      materials: ['керамика'],
      tags: [],
      imageUrls: [`https://media.test/${input.slug}.webp`],
      status: 'PUBLISHED',
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      priceFromMinor: 450_000,
    },
  });
  productIds.push(product.id);

  await prisma.productSearchDoc.create({
    data: {
      productId: product.id,
      shopId: input.shopId,
      categoryPath: `/${categorySlug}/`,
      title: input.title,
      slug: input.slug,
      imageCardUrls: [`https://media.test/${input.slug}-card.webp`],
      imageThumbUrls: [`https://media.test/${input.slug}-thumb.webp`],
      document: input.document,
      priceFromMinor: 450_000,
      inStock: true,
      isPublished: true,
      isHidden: false,
      sourceHash: `hash-${product.id}`,
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  });

  await prisma.$executeRaw`
    INSERT INTO "search"."ProductEmbedding"
      ("productId", "model", "sourceHash", "embedding", "updatedAt")
    VALUES
      (${product.id}, ${MODEL}, ${`hash-${product.id}`},
       ${`[${input.vector.join(',')}]`}::vector, now())
  `;
  return product.id;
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
  mediaIds.push(intent.body.mediaId);
  return intent.body.mediaId as string;
}

describe('Этап 5.2: визуальный поиск и похожие', () => {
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
      data: { slug: categorySlug, name: 'E2E визуальный поиск', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;
    await prisma.searchCategory.create({
      data: { slug: categorySlug, path: `/${categorySlug}/`, name: 'E2E визуальный поиск' },
    });

    // Порог «похожих» фиксируем явно: векторы детерминированные.
    await prisma.platformSetting.update({
      where: { key: 'similar_threshold' },
      data: { value: 0.55 },
    });

    const sourceShop = await createShop(`e2e-visual-source${suffix}`);
    sourceShopId = sourceShop;
    const alternativeShops = [
      await createShop(`e2e-visual-alt1${suffix}`),
      await createShop(`e2e-visual-alt2${suffix}`),
      await createShop(`e2e-visual-alt3${suffix}`),
      await createShop(`e2e-visual-alt4${suffix}`),
      await createShop(`e2e-visual-alt5${suffix}`),
    ];

    sourceProductId = await createProduct({
      shopId: sourceShop,
      slug: `source${suffix}`,
      title: 'Синяя ваза',
      document: 'Синяя ваза ручной работы. Керамика, синий цвет.',
      vector: basis(1, 0),
    });
    ownProductIds = [
      await createProduct({
        shopId: sourceShop,
        slug: `own1${suffix}`,
        title: 'Синяя чашка',
        document: 'Синяя чашка ручной работы. Керамика.',
        vector: basis(0.999, 0.01),
      }),
      await createProduct({
        shopId: sourceShop,
        slug: `own2${suffix}`,
        title: 'Синяя тарелка',
        document: 'Синяя тарелка ручной работы. Керамика.',
        vector: basis(0.998, 0.02),
      }),
    ];
    alternativeProductIds = [
      await createProduct({
        shopId: alternativeShops[0]!,
        slug: `alt1${suffix}`,
        title: 'Синий кувшин',
        document: 'Синий кувшин ручной работы. Керамика.',
        vector: basis(0.99, 0.05),
      }),
      await createProduct({
        shopId: alternativeShops[1]!,
        slug: `alt2${suffix}`,
        title: 'Синяя миска',
        document: 'Синяя миска ручной работы. Керамика.',
        vector: basis(0.98, 0.08),
      }),
      await createProduct({
        shopId: alternativeShops[2]!,
        slug: `alt3${suffix}`,
        title: 'Синий горшок',
        document: 'Синий горшок ручной работы. Керамика.',
        vector: basis(0.97, 0.1),
      }),
      await createProduct({
        shopId: alternativeShops[3]!,
        slug: `alt4${suffix}`,
        title: 'Синяя плошка',
        document: 'Синяя плошка ручной работы. Керамика.',
        vector: basis(0.96, 0.12),
      }),
      await createProduct({
        shopId: alternativeShops[4]!,
        slug: `alt5${suffix}`,
        title: 'Синий бокал',
        document: 'Синий бокал ручной работы. Керамика.',
        vector: basis(0.95, 0.15),
      }),
    ];
  });

  afterAll(async () => {
    await prisma.imageReference.deleteMany({ where: { id: { in: referenceIds } } });
    await prisma.mediaUsage.deleteMany({ where: { ownerType: 'SEARCH_REFERENCE' } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: mediaIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.searchCategory.deleteMany({ where: { slug: categorySlug } });
    await prisma.platformSetting.update({
      where: { key: 'similar_threshold' },
      data: { value: 0.55 },
    });
    await app?.close();
  });

  it('гость загружает фото, получает признаки «предположительно» и выдачу', async () => {
    const guest = request.agent(server);
    const mediaId = await uploadReference(guest, await png(200, 300, { r: 30, g: 90, b: 200 }));

    const response = await guest.post('/api/search/image').send({ mediaId }).expect(201);
    const body = response.body as VisualSearchResponse;
    referenceIds.push(body.refId);

    expect(body.status).toBe('READY');
    expect(body.features.map((feature) => feature.code)).toEqual([
      'color',
      'tone',
      'saturation',
      'shape',
    ]);
    expect(body.features[0]).toMatchObject({ code: 'color', value: 'Синий' });
    // AI-ключей в тестах нет: выдача по словам, признак деградации честный.
    expect(body.degraded).toBe(true);
    expect(body.items.map((item) => item.id)).toContain(sourceProductId);
    expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());

    // Файл референса приватный: публичной раздачи нет.
    const asset = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: mediaId },
      include: { derivatives: true },
    });
    expect(asset.purpose).toBe('SEARCH_REFERENCE');
    expect(asset.derivatives.map((derivative) => derivative.kind)).toEqual(['full']);
    expect(asset.derivatives[0]?.storageKey).toMatch(/^media\/private\//);
    expect(storage.has(asset.derivatives[0]?.storageKey ?? '')).toBe(true);

    // Гость получил cookie сессии и может перечитать выдачу.
    const again = await guest.get(`/api/search/image/${body.refId}`).expect(200);
    expect((again.body as VisualSearchResponse).refId).toBe(body.refId);
    expect((again.body as VisualSearchResponse).features).toEqual(body.features);
  });

  it('чужой референс не виден: другой гость получает 404', async () => {
    const owner = request.agent(server);
    const mediaId = await uploadReference(owner, await png(200, 200, { r: 200, g: 30, b: 30 }));
    const created = await owner.post('/api/search/image').send({ mediaId }).expect(201);
    const refId = (created.body as VisualSearchResponse).refId;
    referenceIds.push(refId);

    const stranger = request.agent(server);
    const foreign = await stranger.get(`/api/search/image/${refId}`).expect(404);
    expect(foreign.body.code).toBe('IMAGE_REFERENCE_NOT_FOUND');

    const anonymous = await request(server).get(`/api/search/image/${refId}`).expect(404);
    expect(anonymous.body.code).toBe('IMAGE_REFERENCE_NOT_FOUND');
  });

  it('удаление референса убирает вектор и файл', async () => {
    const guest = request.agent(server);
    const mediaId = await uploadReference(guest, await png(200, 200, { r: 20, g: 160, b: 60 }));
    const created = await guest.post('/api/search/image').send({ mediaId }).expect(201);
    const refId = (created.body as VisualSearchResponse).refId;

    const asset = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: mediaId },
      include: { derivatives: true },
    });
    const key = asset.derivatives[0]?.storageKey ?? '';
    expect(storage.has(key)).toBe(true);

    await guest.delete(`/api/search/image/${refId}`).expect(204);

    expect(await prisma.imageReference.findUnique({ where: { id: refId } })).toBeNull();
    expect(storage.has(key)).toBe(false);
    const deleted = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
    expect(deleted.status).toBe('DELETED');

    // Повторное удаление — не ошибка, чтение — 404.
    await guest.delete(`/api/search/image/${refId}`).expect(204);
    await guest.get(`/api/search/image/${refId}`).expect(404);
  });

  it('недопустимый файл — нейтральный отказ 422 IMAGE_REJECTED', async () => {
    const guest = request.agent(server);

    const broken = await uploadReference(guest, Buffer.from('not an image at all'));
    const brokenResponse = await guest
      .post('/api/search/image')
      .send({ mediaId: broken })
      .expect(422);
    expect(brokenResponse.body.code).toBe('IMAGE_REJECTED');

    const tiny = await uploadReference(guest, await png(32, 32, { r: 10, g: 10, b: 10 }));
    const tinyResponse = await guest.post('/api/search/image').send({ mediaId: tiny }).expect(422);
    expect(tinyResponse.body.code).toBe('IMAGE_REJECTED');
    expect(tinyResponse.body.message).toBe(
      'Не удалось обработать изображение. Попробуйте другое фото.',
    );
  });

  it('фото товара без входа не загрузить: 401 UNAUTHORIZED', async () => {
    const guest = request.agent(server);
    const response = await guest
      .post('/api/media/uploads')
      .send({ contentType: 'image/png', sizeBytes: 100 })
      .expect(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('похожие: исходный бренд исключён из первых четырёх позиций', async () => {
    const response = await request(server)
      .get(`/api/products/${sourceProductId}/similar?limit=6`)
      .expect(200);

    const items = response.body.items as { readonly id: string; readonly shopId: string }[];
    expect(items).toHaveLength(6);
    const firstFour = items.slice(0, 4);
    expect(firstFour.every((item) => item.shopId !== sourceShopId)).toBe(true);
    // Свой бренд остаётся в выдаче, но ниже защищённых позиций.
    expect(items.slice(4).some((item) => ownProductIds.includes(item.id))).toBe(true);
    expect(items.map((item) => item.id)).toEqual(
      expect.arrayContaining([...alternativeProductIds.slice(0, 4)]),
    );
  });
});
