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
const categorySlug = `e2e-space-cat${suffix}`;
const shopSlug = `e2e-space-a${suffix}`;
const shopBSlug = `e2e-space-b${suffix}`;
const shopCSlug = `e2e-space-c${suffix}`;
const shopAName = `Бренд пространства A${suffix}`;
const shopBName = `Бренд пространства B${suffix}`;
const shopCName = `Бренд пространства C${suffix}`;
const productSlug = `vaza${suffix}`;

type Agent = ReturnType<typeof request.agent>;

interface CompletedMedia {
  readonly id: string;
  readonly status: string;
  readonly urls: { readonly full: string; readonly card: string; readonly thumb: string };
}

let app: INestApplication;
let prisma: PrismaService;
let storage: InMemoryObjectStorage;
let server: Server;
let seller: Agent;
let otherSeller: Agent;
let draftSeller: Agent;
let buyer: Agent;
const accountIds: string[] = [];
const shopIds: string[] = [];
let categoryId = '';
let productId = '';
let variantId = '';
let logoFullUrl = '';

const spaceBody = {
  story: 'Началось всё с маленькой мастерской у моря: глина, печь и терпение.',
  specialization: 'Керамика ручной работы',
  productionInfo: 'Каждое изделие формуется вручную и обжигается дважды.',
  productionTerms: 'Срок изготовления под заказ — от 7 до 14 дней.',
  websiteUrl: 'https://brand-space.example.com',
  socialLinks: ['https://t.me/brand_space', 'https://vk.com/brand_space'],
  returnPolicy: 'Возврат в течение 14 дней при сохранении товарного вида и упаковки.',
};

async function png(): Promise<Buffer> {
  return sharp({
    create: { width: 320, height: 240, channels: 3, background: { r: 120, g: 80, b: 200 } },
  })
    .png()
    .toBuffer();
}

async function uploadImage(agent: Agent): Promise<CompletedMedia> {
  const bytes = await png();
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

async function registerShop(
  agent: Agent,
  email: string,
  name: string,
  slug: string,
): Promise<string> {
  const session = await registerUser(agent, email);
  accountIds.push(session.userId);
  const created = await agent.post('/api/shops').send({ name, slug }).expect(201);
  shopIds.push(created.body.shop.id);
  return created.body.shop.id as string;
}

describe('Этап 5: пространства брендов', () => {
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
      data: { slug: categorySlug, name: 'E2E бренды', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    seller = request.agent(server);
    otherSeller = request.agent(server);
    draftSeller = request.agent(server);
    buyer = request.agent(server);

    const shopAId = await registerShop(
      seller,
      `e2e-space-a${suffix}@example.com`,
      shopAName,
      shopSlug,
    );
    await approveShop(app, shopAId);

    const shopBId = await registerShop(
      otherSeller,
      `e2e-space-b${suffix}@example.com`,
      shopBName,
      shopBSlug,
    );
    await approveShop(app, shopBId);

    // Скрытый, но активный бренд в публичный список попадать не должен.
    const shopCId = await registerShop(
      draftSeller,
      `e2e-space-c${suffix}@example.com`,
      shopCName,
      shopCSlug,
    );
    await prisma.shop.update({
      where: { id: shopCId },
      data: { status: 'ACTIVE', isHidden: true },
    });

    const buyerSession = await registerUser(buyer, `e2e-space-buyer${suffix}@example.com`);
    accountIds.push(buyerSession.userId);

    const created = await seller
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: productSlug,
        title: `Ваза ручной работы ${suffix}`,
        description: 'Ваза из керамики ручной работы для проверки пространства бренда.',
        materials: ['керамика'],
        tags: ['ваза'],
        imageUrls: [`https://example.com/${productSlug}.webp`],
        leadTimeDays: 3,
        variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: 3 }],
      })
      .expect(201);
    productId = created.body.id;
    variantId = created.body.variants[0].id;
    await seller.post(`/api/seller/products/${productId}/publish`).expect(201);
  });

  afterAll(async () => {
    await prisma.embeddingJob.deleteMany({ where: { productId } });
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId } } });
    await prisma.productVariant.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.brandApplication.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.cartItem.deleteMany({ where: { cart: { userId: { in: accountIds } } } });
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.mediaAsset.deleteMany({ where: { ownerUserId: { in: accountIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('PATCH /shops/me сохраняет пространство бренда, а логотип привязывает к media', async () => {
    const logo = await uploadImage(seller);
    const cover = await uploadImage(seller);

    const patched = await seller
      .patch('/api/shops/me')
      .send({ ...spaceBody, logoMediaId: logo.id, coverMediaId: cover.id })
      .expect(200);
    expect(patched.body).toMatchObject({
      ...spaceBody,
      logoMediaId: logo.id,
      coverMediaId: cover.id,
      logoUrl: logo.urls.full,
      coverUrl: cover.urls.full,
    });
    logoFullUrl = patched.body.logoUrl as string;

    const usages = await prisma.mediaUsage.findMany({
      where: { ownerType: 'SHOP', ownerId: shopIds[0] },
    });
    expect(usages.map((usage) => usage.mediaId).sort()).toEqual([logo.id, cover.id].sort());

    const inUse = await seller.delete(`/api/media/${logo.id}`).expect(409);
    expect(inUse.body.code).toBe('MEDIA_IN_USE');
  });

  it('витрина бренда и публичный список отдают пространство без служебных полей', async () => {
    const vitrina = await request(server).get(`/api/shops/${shopSlug}`).expect(200);
    expect(vitrina.body).toMatchObject(spaceBody);
    expect(vitrina.body).not.toHaveProperty('logoMediaId');
    expect(vitrina.body).not.toHaveProperty('coverMediaId');
    expect(vitrina.body).not.toHaveProperty('ownerUserId');
    expect(vitrina.body).not.toHaveProperty('contactPhone');
    expect(vitrina.body).not.toHaveProperty('pickupAddress');

    const list = await request(server).get('/api/shops').expect(200);
    const shops = list.body as Array<{
      id: string;
      slug: string;
      name: string;
      websiteUrl: string | null;
    }>;
    const names = shops.map((shop) => shop.name);
    expect(names).toContain(shopAName);
    expect(names).toContain(shopBName);
    expect(names).not.toContain(shopCName);
    // Сортировка по имени: A идёт раньше B при любом порядке остальных брендов.
    expect(names.indexOf(shopAName)).toBeLessThan(names.indexOf(shopBName));
    expect(shops.find((shop) => shop.name === shopAName)).toMatchObject({
      slug: shopSlug,
      websiteUrl: spaceBody.websiteUrl,
    });
    expect(list.body[0]).not.toHaveProperty('ownerUserId');
  });

  it('валидация ссылок и чужого файла: 422 и 404 без порчи сохранённого логотипа', async () => {
    const badUrl = await seller
      .patch('/api/shops/me')
      .send({ websiteUrl: 'not-a-url' })
      .expect(422);
    expect(badUrl.body.code).toBe('VALIDATION_ERROR');
    await seller
      .patch('/api/shops/me')
      .send({ socialLinks: ['ftp://example.com'] })
      .expect(422);
    await seller
      .patch('/api/shops/me')
      .send({ socialLinks: Array.from({ length: 11 }, (_, i) => `https://example.com/${i}`) })
      .expect(422);

    const foreign = await uploadImage(buyer);
    const foreignLogo = await seller
      .patch('/api/shops/me')
      .send({ logoMediaId: foreign.id })
      .expect(404);
    expect(foreignLogo.body.code).toBe('MEDIA_NOT_FOUND');

    const mine = await seller.get('/api/shops/me').expect(200);
    expect(mine.body.logoUrl).toBe(logoFullUrl);
    expect(mine.body.logoMediaId).not.toBe(foreign.id);
  });

  it('карточка товара и корзина показывают условия и срок до оплаты', async () => {
    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${productSlug}`)
      .expect(200);
    expect(card.body.shop).toMatchObject({
      returnPolicy: spaceBody.returnPolicy,
      productionTerms: spaceBody.productionTerms,
    });

    const cart = await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
    expect(cart.body.items[0]).toMatchObject({
      leadTimeDays: 3,
      shopReturnPolicy: spaceBody.returnPolicy,
    });
  });
});
