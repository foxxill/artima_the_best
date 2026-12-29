import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-mod-cat${suffix}`;
const shopSlug = `e2e-mod-shop${suffix}`;
const brandEmail = `e2e-mod-owner${suffix}@example.com`;
const adminEmail = `e2e-mod-admin${suffix}@example.com`;
const buyerEmail = `e2e-mod-buyer${suffix}@example.com`;
const productSlug = `pled${suffix}`;
const productTitle = `Плед модерации ${suffix}`;
const searchWord = 'модерации';

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let admin: Agent;
let buyer: Agent;
let categoryId = '';
let shopId = '';
let productId = '';
let variantId = '';
let brandId = '';
let adminId = '';
let buyerId = '';
const accountIds: string[] = [];

const hideReason = 'жалоба на несоответствие фотографий';
const hideNote = 'Фото не соответствуют товару';

function itemIds(body: { items: Array<{ id: string }> }): string[] {
  return body.items.map((item) => item.id);
}

async function searchIds(): Promise<string[]> {
  const search = await request(server)
    .get(`/api/search?q=${encodeURIComponent(searchWord)}&limit=48`)
    .expect(200);
  return itemIds(search.body);
}

describe('Этап 4: скрытие товаров модератором', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E модерация', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    admin = request.agent(server);
    buyer = request.agent(server);
    brandId = (await registerUser(brand, brandEmail)).userId;
    adminId = (await registerUser(admin, adminEmail)).userId;
    buyerId = (await registerUser(buyer, buyerEmail)).userId;
    accountIds.push(brandId, adminId, buyerId);

    // Роли читаются из БД: cookie админа перевыпускать не нужно.
    await prisma.accountRole.create({ data: { accountId: adminId, role: 'ADMIN' } });

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Бренд модерации', slug: shopSlug, city: 'Тверь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    const created = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: productSlug,
        title: productTitle,
        description: 'Плед для проверки скрытия товара модератором.',
        materials: ['шерсть'],
        tags: ['плед'],
        imageUrls: [`https://example.com/${productSlug}.webp`],
        variants: [{ title: 'Основной', priceMinor: 120_000, stockQty: 3 }],
      })
      .expect(201);
    productId = created.body.id;
    variantId = created.body.variants[0].id;
    await brand.post(`/api/seller/products/${productId}/publish`).expect(201);
  });

  afterAll(async () => {
    await prisma.productModerationEvent.deleteMany({ where: { productId } });
    await prisma.embeddingJob.deleteMany({ where: { productId } });
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId } } });
    await prisma.productVariant.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { shopId } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.cartItem.deleteMany({ where: { cart: { userId: { in: accountIds } } } });
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('скрытый товар пропадает из каталога, карточки, поиска и корзины', async () => {
    const catalog = await request(server).get(`/api/products?shop=${shopSlug}`).expect(200);
    expect(itemIds(catalog.body)).toContain(productId);
    expect(catalog.body.items[0]).not.toHaveProperty('moderationNote');

    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${productSlug}`)
      .expect(200);
    expect(card.body).not.toHaveProperty('moderationNote');
    expect(card.body).not.toHaveProperty('moderationHiddenAt');
    expect(await searchIds()).toContain(productId);

    const hidden = await admin
      .post(`/api/admin/products/${productId}/hide`)
      .send({ internalReason: hideReason, publicMessage: hideNote })
      .expect(201);
    expect(hidden.body.product).toMatchObject({ id: productId, moderationNote: hideNote });
    expect(hidden.body.product.moderationHiddenAt).not.toBeNull();
    expect(hidden.body.events).toHaveLength(1);
    expect(hidden.body.events[0]).toMatchObject({
      action: 'HIDE',
      internalReason: hideReason,
      publicMessage: hideNote,
      actorUserId: adminId,
    });

    const afterHide = await request(server).get(`/api/products?shop=${shopSlug}`).expect(200);
    expect(itemIds(afterHide.body)).not.toContain(productId);

    const missingCard = await request(server)
      .get(`/api/shops/${shopSlug}/products/${productSlug}`)
      .expect(410);
    expect(missingCard.body.code).toBe('PRODUCT_GONE');

    expect(await searchIds()).not.toContain(productId);

    // Скрытый модератором товар в корзину не добавить: `410 PRODUCT_GONE` (этап 6.1).
    const cart = await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(410);
    expect(cart.body.code).toBe('PRODUCT_GONE');

    const sellerList = await brand.get('/api/seller/products').expect(200);
    const own = (
      sellerList.body as Array<{
        id: string;
        moderationNote: string | null;
        moderationHiddenAt: string | null;
      }>
    ).find((item) => item.id === productId);
    expect(own).toMatchObject({ moderationNote: hideNote });
    expect(own?.moderationHiddenAt).not.toBeNull();
  });

  it('список для модерации фильтрует по бренду, поиску и скрытию', async () => {
    const byShop = await admin.get(`/api/admin/products?shopId=${shopId}`).expect(200);
    expect(byShop.body).toHaveLength(1);
    expect(byShop.body[0]).toMatchObject({
      product: { id: productId, moderationNote: hideNote },
      shop: { id: shopId, slug: shopSlug, name: 'Бренд модерации' },
    });

    const byQuery = await admin
      .get(`/api/admin/products?q=${encodeURIComponent(searchWord)}`)
      .expect(200);
    expect(byQuery.body.map((item: { product: { id: string } }) => item.product.id)).toContain(
      productId,
    );

    const hiddenOnly = await admin.get('/api/admin/products?hidden=true').expect(200);
    expect(hiddenOnly.body.map((item: { product: { id: string } }) => item.product.id)).toContain(
      productId,
    );
    const visibleOnly = await admin.get('/api/admin/products?hidden=false').expect(200);
    expect(
      visibleOnly.body.map((item: { product: { id: string } }) => item.product.id),
    ).not.toContain(productId);

    const unknown = await admin
      .get('/api/admin/products?shopId=00000000-0000-7000-8000-000000000000')
      .expect(404);
    expect(unknown.body.code).toBe('SHOP_NOT_FOUND');
  });

  it('повторная публикация брендом не возвращает скрытый товар', async () => {
    await brand.post(`/api/seller/products/${productId}/unpublish`).expect(201);
    const republished = await brand.post(`/api/seller/products/${productId}/publish`).expect(201);
    expect(republished.body).toMatchObject({ status: 'PUBLISHED', moderationNote: hideNote });
    expect(republished.body.moderationHiddenAt).not.toBeNull();

    const catalog = await request(server).get(`/api/products?shop=${shopSlug}`).expect(200);
    expect(itemIds(catalog.body)).not.toContain(productId);
    expect(await searchIds()).not.toContain(productId);
    await request(server).get(`/api/shops/${shopSlug}/products/${productSlug}`).expect(410);
  });

  it('права, обязательные пояснения и повторное скрытие', async () => {
    expect((await buyer.get('/api/admin/products').expect(403)).body.code).toBe('ROLE_REQUIRED');
    expect((await buyer.get(`/api/admin/products/${productId}`).expect(403)).body.code).toBe(
      'ROLE_REQUIRED',
    );

    await prisma.accountRole.create({ data: { accountId: brandId, role: 'MODERATOR' } });
    const ownReview = await brand.get(`/api/admin/products/${productId}`).expect(403);
    expect(ownReview.body.code).toBe('OWN_SHOP_MODERATION');
    const ownRestore = await brand
      .post(`/api/admin/products/${productId}/restore`)
      .send({ internalReason: 'вернуть' })
      .expect(403);
    expect(ownRestore.body.code).toBe('OWN_SHOP_MODERATION');

    const noReason = await admin
      .post(`/api/admin/products/${productId}/hide`)
      .send({ publicMessage: hideNote })
      .expect(422);
    expect(noReason.body.code).toBe('MODERATION_REASON_REQUIRED');
    const noMessage = await admin
      .post(`/api/admin/products/${productId}/hide`)
      .send({ internalReason: hideReason })
      .expect(422);
    expect(noMessage.body.code).toBe('MODERATION_MESSAGE_REQUIRED');
    const restoreNoReason = await admin
      .post(`/api/admin/products/${productId}/restore`)
      .send({})
      .expect(422);
    expect(restoreNoReason.body.code).toBe('MODERATION_REASON_REQUIRED');

    const twice = await admin
      .post(`/api/admin/products/${productId}/hide`)
      .send({ internalReason: hideReason, publicMessage: hideNote })
      .expect(412);
    expect(twice.body.code).toBe('INVALID_STATUS_TRANSITION');

    const missing = await admin
      .get('/api/admin/products/00000000-0000-7000-8000-000000000000')
      .expect(404);
    expect(missing.body.code).toBe('PRODUCT_NOT_FOUND');
    const hideMissing = await admin
      .post('/api/admin/products/00000000-0000-7000-8000-000000000000/hide')
      .send({ internalReason: 'причина', publicMessage: 'сообщение' })
      .expect(404);
    expect(hideMissing.body.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('restore возвращает товар на витрину, в поиск и корзину', async () => {
    const restored = await admin
      .post(`/api/admin/products/${productId}/restore`)
      .send({ internalReason: 'фотографии проверены' })
      .expect(201);
    expect(restored.body.product.moderationHiddenAt).toBeNull();
    expect(restored.body.product.moderationNote).toBeNull();
    expect(restored.body.events.map((event: { action: string }) => event.action)).toEqual([
      'HIDE',
      'RESTORE',
    ]);

    const twice = await admin
      .post(`/api/admin/products/${productId}/restore`)
      .send({ internalReason: 'повторно' })
      .expect(412);
    expect(twice.body.code).toBe('INVALID_STATUS_TRANSITION');

    const catalog = await request(server).get(`/api/products?shop=${shopSlug}`).expect(200);
    expect(itemIds(catalog.body)).toContain(productId);
    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${productSlug}`)
      .expect(200);
    expect(card.body).not.toHaveProperty('moderationNote');
    expect(await searchIds()).toContain(productId);

    const cart = await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
    expect(cart.body.items[0]).toMatchObject({ productId, isAvailable: true });

    const sellerList = await brand.get('/api/seller/products').expect(200);
    const own = (
      sellerList.body as Array<{
        id: string;
        moderationNote: string | null;
        moderationHiddenAt: string | null;
      }>
    ).find((item) => item.id === productId);
    expect(own).toMatchObject({ moderationNote: null, moderationHiddenAt: null });
  });
});
