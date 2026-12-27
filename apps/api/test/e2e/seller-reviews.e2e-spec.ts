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
const categorySlug = `e2e-seller-reviews-cat${suffix}`;
const shopASlug = `e2e-seller-reviews-a${suffix}`;
const shopBSlug = `e2e-seller-reviews-b${suffix}`;
const productSlug = `e2e-seller-reviews-item${suffix}`;
const brandAEmail = `e2e-seller-reviews-brand-a${suffix}@example.com`;
const brandBEmail = `e2e-seller-reviews-brand-b${suffix}@example.com`;
const buyerEmail = `e2e-seller-reviews-buyer${suffix}@example.com`;
const noShopEmail = `e2e-seller-reviews-noshop${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface ReplyBody {
  readonly text: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface SellerReviewBody {
  readonly id: string;
  readonly productId: string;
  readonly productTitle: string | null;
  readonly status: 'VISIBLE' | 'HIDDEN';
  readonly reply: ReplyBody | null;
}

interface SellerReviewListBody {
  readonly items: readonly SellerReviewBody[];
  readonly nextCursor: string | null;
}

interface PublicReviewBody {
  readonly id: string;
  readonly sellerReply: ReplyBody | null;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brandA: Agent;
let brandB: Agent;
let buyer: Agent;
let noShopSeller: Agent;
let categoryId = '';
let shopAId = '';
let shopBId = '';
let productId = '';
let visibleReviewId = '';
let hiddenReviewId = '';
let foreignReviewId = '';
const accountIds: string[] = [];

describe('Этап 8 «Кабинеты v1»: ответ бренда на отзыв', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E ответы бренда', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brandA = request.agent(server);
    brandB = request.agent(server);
    buyer = request.agent(server);
    noShopSeller = request.agent(server);
    const brandASession = await registerUser(brandA, brandAEmail);
    const brandBSession = await registerUser(brandB, brandBEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    const noShopSession = await registerUser(noShopSeller, noShopEmail);
    accountIds.push(
      brandASession.userId,
      brandBSession.userId,
      buyerSession.userId,
      noShopSession.userId,
    );
    // Роль SELLER без мастерской: кабинет должен ответить `404 SHOP_NOT_FOUND`.
    await prisma.accountRole.createMany({
      data: [{ accountId: noShopSession.userId, role: 'SELLER' }],
    });

    const shopA = await brandA
      .post('/api/shops')
      .send({ name: 'Мастерская ответов A', slug: shopASlug, city: 'Тула', pickupAvailable: true })
      .expect(201);
    shopAId = shopA.body.shop.id;
    await approveShop(app, shopAId);

    const shopB = await brandB
      .post('/api/shops')
      .send({ name: 'Мастерская ответов B', slug: shopBSlug, city: 'Тула', pickupAvailable: false })
      .expect(201);
    shopBId = shopB.body.shop.id;
    await approveShop(app, shopBId);

    const created = await brandA
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: productSlug,
        title: 'Свеча для ответов',
        description: 'Товар для e2e ответов бренда.',
        materials: ['воск'],
        tags: [],
        imageUrls: [`https://example.com/${productSlug}.webp`],
        variants: [{ title: 'Основной', priceMinor: 150_000, stockQty: 3 }],
      })
      .expect(201);
    productId = created.body.id;
    await brandA.post(`/api/seller/products/${productId}/publish`).expect(201);

    // Отзывы создаются напрямую: заказ и получение для проверки ответа не нужны.
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    const visible = await prisma.review.create({
      data: {
        productId,
        shopId: shopAId,
        authorUserId: buyerSession.userId,
        orderId: 'e2e-seller-reviews-order-1',
        authorName: 'A.',
        rating: 5,
        text: 'Очень доволен покупкой',
        status: 'VISIBLE',
        createdAt: hoursAgo(3),
      },
    });
    visibleReviewId = visible.id;
    const hidden = await prisma.review.create({
      data: {
        productId,
        shopId: shopAId,
        authorUserId: 'e2e-fixture-author-2',
        orderId: 'e2e-seller-reviews-order-2',
        authorName: 'Б.',
        rating: 2,
        text: 'Не подошло',
        status: 'HIDDEN',
        createdAt: hoursAgo(2),
      },
    });
    hiddenReviewId = hidden.id;
    const foreign = await prisma.review.create({
      data: {
        productId: 'e2e-foreign-product',
        shopId: shopBId,
        authorUserId: 'e2e-fixture-author-3',
        orderId: 'e2e-seller-reviews-order-3',
        authorName: 'В.',
        rating: 4,
        text: 'Нормально',
        status: 'VISIBLE',
        createdAt: hoursAgo(1),
      },
    });
    foreignReviewId = foreign.id;
  });

  afterAll(async () => {
    await prisma.reviewReply.deleteMany({
      where: { reviewId: { in: [visibleReviewId, hiddenReviewId, foreignReviewId] } },
    });
    await prisma.review.deleteMany({
      where: { id: { in: [visibleReviewId, hiddenReviewId, foreignReviewId] } },
    });
    await prisma.embeddingJob.deleteMany({ where: { productId } });
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId } } });
    await prisma.productModerationEvent.deleteMany({ where: { productId } });
    await prisma.productVariant.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { id: productId } });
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

  it('кабинет отзывов требует роль SELLER и мастерскую', async () => {
    await request(server).get('/api/seller/reviews').expect(401);
    await buyer.get('/api/seller/reviews').expect(403);

    const noShop = await noShopSeller.get('/api/seller/reviews').expect(404);
    expect(noShop.body.code).toBe('SHOP_NOT_FOUND');
  });

  it('бренд видит только отзывы своей мастерской, включая скрытые', async () => {
    const own = await brandA.get('/api/seller/reviews').expect(200);
    const list = own.body as SellerReviewListBody;

    expect(list.items.map((item) => item.id)).toEqual([hiddenReviewId, visibleReviewId]);
    expect(list.items[1]).toMatchObject({
      status: 'VISIBLE',
      productTitle: 'Свеча для ответов',
      reply: null,
    });
    expect(list.items[0]).toMatchObject({ status: 'HIDDEN' });

    const other = await brandB.get('/api/seller/reviews').expect(200);
    expect((other.body as SellerReviewListBody).items.map((item) => item.id)).toEqual([
      foreignReviewId,
    ]);
  });

  it('ответ виден покупателю на карточке товара, повторный PUT меняет текст', async () => {
    const created = await brandA
      .put(`/api/seller/reviews/${visibleReviewId}/reply`)
      .send({ text: 'Спасибо за отзыв!' })
      .expect(200);
    expect((created.body as ReplyBody).text).toBe('Спасибо за отзыв!');

    const publicList = await request(server).get(`/api/products/${productId}/reviews`).expect(200);
    const visible = (publicList.body.items as PublicReviewBody[]).find(
      (item) => item.id === visibleReviewId,
    );
    expect(visible?.sellerReply?.text).toBe('Спасибо за отзыв!');

    await brandA
      .put(`/api/seller/reviews/${visibleReviewId}/reply`)
      .send({ text: 'Спасибо, рады стараться!' })
      .expect(200);

    const updated = await request(server).get(`/api/products/${productId}/reviews`).expect(200);
    expect(
      (updated.body.items as PublicReviewBody[]).find((item) => item.id === visibleReviewId)
        ?.sellerReply?.text,
    ).toBe('Спасибо, рады стараться!');
    expect(await prisma.reviewReply.count({ where: { reviewId: visibleReviewId } })).toBe(1);
  });

  it('чужой отзыв — 404 REVIEW_NOT_FOUND, короткий текст — 422', async () => {
    const foreign = await brandA
      .put(`/api/seller/reviews/${foreignReviewId}/reply`)
      .send({ text: 'Не мой отзыв' })
      .expect(404);
    expect(foreign.body.code).toBe('REVIEW_NOT_FOUND');

    const short = await brandA
      .put(`/api/seller/reviews/${visibleReviewId}/reply`)
      .send({ text: ' о ' })
      .expect(422);
    expect(short.body.code).toBe('VALIDATION_ERROR');
  });

  it('ответ на скрытый отзыв сохраняется, но публично не показывается', async () => {
    await brandA
      .put(`/api/seller/reviews/${hiddenReviewId}/reply`)
      .send({ text: 'Разберёмся и вернёмся' })
      .expect(200);

    const own = await brandA.get('/api/seller/reviews').expect(200);
    const hidden = (own.body as SellerReviewListBody).items.find(
      (item) => item.id === hiddenReviewId,
    );
    expect(hidden?.reply?.text).toBe('Разберёмся и вернёмся');

    const publicList = await request(server).get(`/api/products/${productId}/reviews`).expect(200);
    expect((publicList.body.items as PublicReviewBody[]).map((item) => item.id)).toEqual([
      visibleReviewId,
    ]);
  });

  it('пагинация: limit=1 отдаёт курсор, мусорный курсор — 422', async () => {
    const first = await brandA.get('/api/seller/reviews?limit=1').expect(200);
    const page = first.body as SellerReviewListBody;
    expect(page.items).toHaveLength(1);
    // Сначала новые: скрытый отзыв создан на час позже видимого.
    expect(page.items[0]?.id).toBe(hiddenReviewId);
    expect(page.nextCursor).toBeTruthy();

    const second = await brandA
      .get(`/api/seller/reviews?limit=1&cursor=${encodeURIComponent(page.nextCursor ?? '')}`)
      .expect(200);
    expect((second.body as SellerReviewListBody).items[0]?.id).toBe(visibleReviewId);

    const invalid = await brandA
      .get('/api/seller/reviews?cursor=not-a-cursor')
      .expect(422);
    expect(invalid.body.code).toBe('INVALID_CURSOR');
  });
});
