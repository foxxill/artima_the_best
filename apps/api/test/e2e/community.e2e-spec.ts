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
const categorySlug = `e2e-community-cat${suffix}`;
const shopASlug = `e2e-community-a${suffix}`;
const shopBSlug = `e2e-community-b${suffix}`;
const brandAEmail = `e2e-community-brand-a${suffix}@example.com`;
const brandBEmail = `e2e-community-brand-b${suffix}@example.com`;
const buyerEmail = `e2e-community-buyer${suffix}@example.com`;
const otherBuyerEmail = `e2e-community-other${suffix}@example.com`;
const moderatorEmail = `e2e-community-moderator${suffix}@example.com`;
const productASlugs = [`svecha${suffix}`, `pano${suffix}`];
const productBSlug = `vaza${suffix}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let buyer: Agent;
let otherBuyer: Agent;
let moderator: Agent;
let categoryId = '';
let shopAId = '';
let shopBId = '';
let productA1Id = '';
let productA2Id = '';
let productB1Id = '';
const productIds: string[] = [];
const accountIds: string[] = [];

function ids(body: Array<{ id: string }>): string[] {
  return body.map((item) => item.id);
}

describe('Этап 8: избранное и подписки', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E сообщество', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    const brandA = request.agent(server);
    const brandB = request.agent(server);
    buyer = request.agent(server);
    otherBuyer = request.agent(server);
    moderator = request.agent(server);
    const brandASession = await registerUser(brandA, brandAEmail);
    const brandBSession = await registerUser(brandB, brandBEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    const otherSession = await registerUser(otherBuyer, otherBuyerEmail);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    accountIds.push(
      brandASession.userId,
      brandBSession.userId,
      buyerSession.userId,
      otherSession.userId,
      moderatorSession.userId,
    );

    // Роли читаются из БД: cookie перевыпускать не нужно.
    await prisma.accountRole.createMany({
      data: [{ accountId: moderatorSession.userId, role: 'MODERATOR' }],
    });

    const shopA = await brandA
      .post('/api/shops')
      .send({ name: 'Мастерская А', slug: shopASlug, city: 'Тверь', pickupAvailable: true })
      .expect(201);
    shopAId = shopA.body.shop.id;
    await approveShop(app, shopAId);

    const shopB = await brandB
      .post('/api/shops')
      .send({ name: 'Мастерская Б', slug: shopBSlug, city: 'Тула', pickupAvailable: true })
      .expect(201);
    shopBId = shopB.body.shop.id;
    await approveShop(app, shopBId);

    for (const [index, slug] of productASlugs.entries()) {
      const created = await brandA
        .post('/api/seller/products')
        .send({
          categoryId,
          slug,
          title: `Товар А${index + 1}`,
          description: 'Товар мастерской А для проверки сообщества.',
          materials: ['глина'],
          tags: [],
          imageUrls: [`https://example.com/${slug}.webp`],
          variants: [{ title: 'Основной', priceMinor: 100_000 + index * 10_000, stockQty: 5 }],
        })
        .expect(201);
      productIds.push(created.body.id);
      await brandA.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
    }
    productA1Id = productIds[0] ?? '';
    productA2Id = productIds[1] ?? '';

    const createdB = await brandB
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: productBSlug,
        title: 'Товар Б1',
        description: 'Товар мастерской Б для проверки сообщества.',
        materials: ['керамика'],
        tags: [],
        imageUrls: [`https://example.com/${productBSlug}.webp`],
        variants: [{ title: 'Основной', priceMinor: 150_000, stockQty: 3 }],
      })
      .expect(201);
    productB1Id = createdB.body.id;
    productIds.push(productB1Id);
    await brandB.post(`/api/seller/products/${createdB.body.id}/publish`).expect(201);
  });

  afterAll(async () => {
    await prisma.favorite.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.brandFollow.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockMovement.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.stockReservation.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.productModerationEvent.deleteMany({
      where: { productId: { in: productIds } },
    });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { shopId: { in: [shopAId, shopBId] } } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId: { in: [shopAId, shopBId] } } });
    await prisma.brandApplication.deleteMany({ where: { shopId: { in: [shopAId, shopBId] } } });
    await prisma.shop.deleteMany({ where: { id: { in: [shopAId, shopBId] } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('личные списки требуют входа', async () => {
    await request(server).get('/api/me/favorites').expect(401);
    await request(server).get('/api/me/follows').expect(401);

    const anonymous = request.agent(server);
    await anonymous.put(`/api/me/favorites/${productA1Id}`).expect(401);
    await anonymous.put(`/api/me/follows/${shopAId}`).expect(401);
  });

  it('избранное идемпотентно, принадлежит только покупателю и проверяет видимость', async () => {
    await buyer.put(`/api/me/favorites/${productA1Id}`).expect(204);
    await buyer.put(`/api/me/favorites/${productA1Id}`).expect(204);
    expect(ids((await buyer.get('/api/me/favorites').expect(200)).body)).toEqual([productA1Id]);

    await buyer.put(`/api/me/favorites/${productB1Id}`).expect(204);
    const favorites = await buyer.get('/api/me/favorites').expect(200);
    expect(ids(favorites.body).sort()).toEqual([productA1Id, productB1Id].sort());
    expect(favorites.body[0]).toMatchObject({
      shopSlug: expect.any(String),
      shopName: expect.any(String),
      category: { slug: categorySlug, name: 'E2E сообщество' },
    });

    // Чужое избранное недоступно: у второго покупателя список пуст.
    expect((await otherBuyer.get('/api/me/favorites').expect(200)).body).toEqual([]);

    const missing = await buyer
      .put('/api/me/favorites/00000000-0000-7000-8000-000000000000')
      .expect(404);
    expect(missing.body.code).toBe('PRODUCT_NOT_FOUND');

    await buyer.delete(`/api/me/favorites/${productB1Id}`).expect(204);
    await buyer.delete(`/api/me/favorites/${productB1Id}`).expect(204);
    await buyer
      .delete('/api/me/favorites/00000000-0000-7000-8000-000000000000')
      .expect(204);
    expect(ids((await buyer.get('/api/me/favorites').expect(200)).body)).toEqual([productA1Id]);
  });

  it('подписка отдаёт публичные бренды и их новинки, повтор и отписка идемпотентны', async () => {
    await buyer.put(`/api/me/follows/${shopAId}`).expect(204);
    await buyer.put(`/api/me/follows/${shopAId}`).expect(204);
    await buyer.put(`/api/me/follows/${shopBId}`).expect(204);

    const follows = await buyer.get('/api/me/follows').expect(200);
    const shops = follows.body.shops as Array<Record<string, unknown>>;
    expect(shops.map((item) => item.id).sort()).toEqual([shopAId, shopBId].sort());
    expect(shops[0]).toMatchObject({
      slug: expect.any(String),
      name: expect.any(String),
      returnPolicy: null,
      shippingPriceMinor: 0,
      pickupAvailable: true,
    });
    // Публичный контракт: без владельца и контактов.
    expect(shops[0]).not.toHaveProperty('ownerUserId');
    expect(shops[0]).not.toHaveProperty('contactPhone');
    expect(ids(follows.body.newProducts).sort()).toEqual(
      [productA1Id, productA2Id, productB1Id].sort(),
    );

    expect((await otherBuyer.get('/api/me/follows').expect(200)).body).toEqual({
      shops: [],
      newProducts: [],
    });

    const hiddenShop = await buyer
      .put('/api/me/follows/00000000-0000-7000-8000-000000000000')
      .expect(404);
    expect(hiddenShop.body.code).toBe('SHOP_NOT_FOUND');

    await buyer.delete(`/api/me/follows/${shopBId}`).expect(204);
    await buyer.delete(`/api/me/follows/${shopBId}`).expect(204);
    const afterUnfollow = await buyer.get('/api/me/follows').expect(200);
    expect((afterUnfollow.body.shops as Array<{ id: string }>).map((item) => item.id)).toEqual([
      shopAId,
    ]);
    expect(ids(afterUnfollow.body.newProducts).sort()).toEqual([productA1Id, productA2Id].sort());
  });

  it('скрытый товар и приостановленный бренд выпадают из списков и ленты', async () => {
    const hidden = await moderator
      .post(`/api/admin/products/${productA1Id}/hide`)
      .send({
        internalReason: 'фото не соответствуют товару',
        publicMessage: 'Фото не соответствуют товару',
      })
      .expect(201);
    expect(hidden.body.product.moderationHiddenAt).not.toBeNull();

    expect((await buyer.get('/api/me/favorites').expect(200)).body).toEqual([]);
    const blockedFavorite = await buyer.put(`/api/me/favorites/${productA1Id}`).expect(404);
    expect(blockedFavorite.body.code).toBe('PRODUCT_NOT_FOUND');

    const followsAfterHide = await buyer.get('/api/me/follows').expect(200);
    expect(ids(followsAfterHide.body.newProducts)).toEqual([productA2Id]);

    // Приостановка бренда: подписка остаётся в БД, но публично бренда и его товаров нет.
    await prisma.shop.update({ where: { id: shopAId }, data: { status: 'SUSPENDED' } });

    expect((await buyer.get('/api/me/follows').expect(200)).body).toEqual({
      shops: [],
      newProducts: [],
    });
    const blockedFollow = await buyer.put(`/api/me/follows/${shopAId}`).expect(404);
    expect(blockedFollow.body.code).toBe('SHOP_NOT_FOUND');

    // Товары других брендов по-прежнему можно добавлять в избранное.
    await buyer.put(`/api/me/favorites/${productB1Id}`).expect(204);
    expect(ids((await buyer.get('/api/me/favorites').expect(200)).body)).toEqual([productB1Id]);
  });
});

