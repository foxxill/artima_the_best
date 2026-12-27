import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const rootSlug = `e2e-quality-root-${runId}`;
const childSlug = `e2e-quality-child-${runId}`;
const shopSlug = `e2e-quality-shop-${runId}`;
const brandEmail = `e2e-quality-brand-${runId}@example.com`;

/** Описание длиннее порога автопроверки (`MIN_DESCRIPTION_LENGTH`). */
const LONG_DESCRIPTION =
  'Плед ручной работы из мериносовой шерсти: крупная вязка, мягкая фактура, бережная упаковка и доставка по России.';

const PHOTOS = [
  `https://example.com/quality-${runId}-1.jpg`,
  `https://example.com/quality-${runId}-2.jpg`,
  `https://example.com/quality-${runId}-3.jpg`,
];

type Agent = ReturnType<typeof request.agent>;

interface ReviewBody {
  readonly reviewState: string;
  readonly qualityScore: number;
  readonly issues: readonly {
    readonly code: string;
    readonly field: string;
    readonly severity: string;
  }[];
}

interface SellerProductBody {
  readonly id: string;
  readonly slug: string;
  readonly status: string;
  readonly reviewState: string;
  readonly qualityScore: number | null;
  readonly imageUrls: readonly string[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let shopId = '';
let rootId = '';
let childId = '';
let brandUserId = '';
const accountIds: string[] = [];

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    categoryId: rootId,
    title: `Товар автопроверки ${runId}`,
    description: LONG_DESCRIPTION,
    materials: ['шерсть'],
    tags: [],
    imageUrls: PHOTOS,
    variants: [{ title: 'Основной', priceMinor: 300_000, stockQty: 2 }],
    ...overrides,
  };
}

async function createProduct(overrides: Record<string, unknown> = {}): Promise<SellerProductBody> {
  const response = await brand.post('/api/seller/products').send(payload(overrides)).expect(201);
  return response.body as SellerProductBody;
}

async function submit(productId: string): Promise<ReviewBody> {
  const response = await brand.post(`/api/seller/products/${productId}/submit`).expect(201);
  return response.body as ReviewBody;
}

/** Готовый файл `media` с заданными размерами и хешем: галерея проверяется без S3. */
async function createMediaAsset(input: {
  readonly checksum: string;
  readonly width: number;
  readonly height: number;
}): Promise<string> {
  const asset = await prisma.mediaAsset.create({
    data: {
      ownerUserId: brandUserId,
      purpose: 'PRODUCT',
      bucket: 'art-shop-test',
      storageKey: `media/source/e2e-quality-${runId}-${randomUUID()}`,
      mimeType: 'image/webp',
      sizeBytes: 1024,
      width: input.width,
      height: input.height,
      checksumSha256: input.checksum,
      status: 'READY',
    },
  });
  await prisma.mediaDerivative.create({
    data: {
      mediaId: asset.id,
      kind: 'full',
      storageKey: `media/public/${asset.id}/full.webp`,
      width: input.width,
      height: input.height,
      sizeBytes: 512,
    },
  });
  return asset.id;
}

describe('Этап 2.2 программы: автопроверки и полнота карточки', () => {
  beforeAll(async () => {
    // Этап 2.2 проверяет только автопроверку: ручная очередь этапа 2.3 выключена.
    process.env.MODERATION_NEW_SHOP_LIMIT = '0';
    process.env.MODERATION_RISK_CATEGORY_SLUGS = '';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E автопроверка', path: `/${rootSlug}/`, depth: 0 },
    });
    rootId = root.id;
    const child = await prisma.category.create({
      data: {
        slug: childSlug,
        name: 'E2E автопроверка лист',
        parentId: root.id,
        path: `/${rootSlug}/${childSlug}/`,
        depth: 1,
      },
    });
    childId = child.id;

    brand = request.agent(server);
    const session = await registerUser(brand, brandEmail);
    accountIds.push(session.userId);
    brandUserId = session.userId;
    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская автопроверки', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);
  });

  afterAll(async () => {
    const products = await prisma.product.findMany({ where: { shopId }, select: { id: true } });
    const productIds = products.map((product) => product.id);
    if (productIds.length > 0) {
      await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productModerationEvent.deleteMany({
        where: { productId: { in: productIds } },
      });
      await prisma.productAttribute.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productImage.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    }
    await prisma.mediaAsset.deleteMany({ where: { ownerUserId: brandUserId } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.attributeDefinition.deleteMany({ where: { categoryId: childId } });
    await prisma.searchCategory.deleteMany({ where: { slug: { in: [rootSlug, childSlug] } } });
    await prisma.category.deleteMany({ where: { id: { in: [childId, rootId] } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    delete process.env.MODERATION_NEW_SHOP_LIMIT;
    delete process.env.MODERATION_RISK_CATEGORY_SLUGS;
    await app?.close();
  });

  it('неполная карточка получает CHANGES_REQUESTED с замечаниями по полям', async () => {
    const created = await createProduct({
      title: `Черновик проверки ${runId}`,
      description: 'Коротко о товаре',
      imageUrls: [],
    });

    const review = await submit(created.id);
    expect(review.reviewState).toBe('CHANGES_REQUESTED');
    expect(review.qualityScore).toBe(60);
    expect(review.issues.map((issue) => [issue.code, issue.field, issue.severity])).toEqual([
      ['PHOTOS_MIN', 'images', 'BLOCKING'],
      ['DESCRIPTION_LENGTH', 'description', 'BLOCKING'],
    ]);

    // Статус проверка не меняет: черновик остаётся черновиком.
    const list = await brand.get('/api/seller/products').expect(200);
    const stored = (list.body as SellerProductBody[]).find((item) => item.id === created.id);
    expect(stored?.status).toBe('DRAFT');
    expect(stored?.reviewState).toBe('CHANGES_REQUESTED');
    expect(stored?.qualityScore).toBe(60);
  });

  it('полная карточка проходит автопроверку и получает AUTO_REVIEW', async () => {
    const created = await createProduct({ title: `Полная карточка ${runId}` });

    const review = await submit(created.id);
    expect(review).toEqual({ reviewState: 'AUTO_REVIEW', qualityScore: 100, issues: [] });

    // Повторная подача разрешена и даёт тот же результат.
    expect(await submit(created.id)).toEqual(review);
  });

  it('запрещённое слово из словаря в названии останавливает автопроверку', async () => {
    const created = await createProduct({ title: `Реплика люкс ${runId}` });

    const review = await submit(created.id);
    expect(review.reviewState).toBe('CHANGES_REQUESTED');
    expect(review.issues[0]).toMatchObject({ code: 'BANNED_WORDS', field: 'title' });
    expect(review.qualityScore).toBe(100 - 30);
  });

  it('обязательная характеристика категории попадает в замечания', async () => {
    await prisma.attributeDefinition.create({
      data: {
        categoryId: childId,
        code: 'material_e2e',
        name: 'Материал',
        type: 'TEXT',
        isRequired: true,
      },
    });
    const created = await createProduct({
      categoryId: childId,
      title: `Товар с обязательным атрибутом ${runId}`,
    });

    const incomplete = await submit(created.id);
    expect(incomplete.reviewState).toBe('CHANGES_REQUESTED');
    expect(incomplete.issues[0]).toMatchObject({
      code: 'ATTRIBUTES_REQUIRED',
      field: 'attributes',
      details: { codes: ['material_e2e'] },
    });
    expect(incomplete.qualityScore).toBe(80);

    await brand
      .patch(`/api/seller/products/${created.id}`)
      .send({ attributes: { material_e2e: 'Меринос' } })
      .expect(200);

    const fixed = await submit(created.id);
    expect(fixed).toEqual({ reviewState: 'AUTO_REVIEW', qualityScore: 100, issues: [] });
  });

  it('правка опубликованного товара запускает повторную проверку и не снимает с публикации', async () => {
    const created = await createProduct({ title: `Опубликованный товар ${runId}` });
    await brand.post(`/api/seller/products/${created.id}/publish`).expect(201);

    const renamed = await brand
      .patch(`/api/seller/products/${created.id}`)
      .send({ title: `Опубликованный товар ${runId} обновлён` })
      .expect(200);
    expect(renamed.body).toMatchObject({
      status: 'PUBLISHED',
      reviewState: 'AUTO_REVIEW',
      qualityScore: 100,
    });

    // Правка галереи — тоже существенная: карточка остаётся на витрине до решения модерации.
    const withoutPhotos = await brand
      .patch(`/api/seller/products/${created.id}`)
      .send({ imageUrls: [], imageMediaIds: [] })
      .expect(200);
    expect(withoutPhotos.body).toMatchObject({
      status: 'PUBLISHED',
      reviewState: 'CHANGES_REQUESTED',
      qualityScore: 75,
    });

    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${created.slug}`)
      .expect(200);
    expect(card.body.id).toBe(created.id);
  });

  it('дубликаты фото по хешу и маленькое разрешение ловятся через media', async () => {
    const duplicated = `e2e-hash-${runId}`;
    const first = await createMediaAsset({ checksum: duplicated, width: 1200, height: 1200 });
    const second = await createMediaAsset({ checksum: duplicated, width: 1200, height: 1200 });
    const small = await createMediaAsset({ checksum: `e2e-hash-small-${runId}`, width: 640, height: 640 });
    const created = await createProduct({
      title: `Дубликаты фото ${runId}`,
      imageUrls: [],
      imageMediaIds: [first, second, small],
    });

    const review = await submit(created.id);
    expect(review.reviewState).toBe('CHANGES_REQUESTED');
    expect(review.issues.map((issue) => issue.code)).toEqual(['PHOTO_RESOLUTION', 'DUPLICATE_PHOTOS']);
    expect(review.qualityScore).toBe(100 - 10 - 15);
  });
});

