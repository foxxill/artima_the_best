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
const categorySlug = `e2e-reviews-cat${suffix}`;
const shopSlug = `e2e-reviews-shop${suffix}`;
const productSlug = `e2e-reviews-item${suffix}`;
const brandEmail = `e2e-reviews-brand${suffix}@example.com`;
const buyerEmail = `anna.reviews${suffix}@example.com`;
const otherEmail = `boris.reviews${suffix}@example.com`;
const moderatorEmail = `e2e-reviews-mod${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let buyer: Agent;
let other: Agent;
let moderator: Agent;
let categoryId = '';
let shopId = '';
let productId = '';
let variantId = '';
let annaReviewId = '';
let otherReviewId = '';
let moderatorUserId = '';
const accountIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

async function completePurchase(agent: Agent, key: string): Promise<string> {
  idempotencyKeys.push(key);
  await agent.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
  const checkout = await agent
    .post('/api/checkout')
    .set('Idempotency-Key', key)
    .send({
      contactName: 'Покупатель отзывов',
      contactPhone: '+7 900 111-22-33',
      delivery: [{ shopId, method: 'pickup' }],
    })
    .expect(201);
  checkoutIds.push(checkout.body.checkoutId);
  const orderId = checkout.body.orders[0].id as string;
  orderIds.push(orderId);

  await brand.post(`/api/seller/orders/${orderId}/ship`).send({}).expect(201);
  await agent.post(`/api/orders/${orderId}/complete`).send({}).expect(201);
  return orderId;
}

describe('Этап 9: отзывы', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E отзывы', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    buyer = request.agent(server);
    other = request.agent(server);
    moderator = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    const otherSession = await registerUser(other, otherEmail);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    accountIds.push(
      brandSession.userId,
      buyerSession.userId,
      otherSession.userId,
      moderatorSession.userId,
    );

    // Роли читаются из БД: cookie перевыпускать не нужно.
    moderatorUserId = moderatorSession.userId;
    await prisma.accountRole.createMany({
      data: [{ accountId: moderatorSession.userId, role: 'MODERATOR' }],
    });

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская отзывов', slug: shopSlug, city: 'Тверь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    const created = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: productSlug,
        title: 'Ваза для отзывов',
        description: 'Товар для проверки отзывов.',
        materials: ['глина'],
        tags: ['лимит'],
        imageUrls: [`https://example.com/${productSlug}.webp`],
        variants: [{ title: 'Основной', priceMinor: 100_000, stockQty: 5 }],
      })
      .expect(201);
    productId = created.body.id;
    variantId = created.body.variants[0].id;
    await brand.post(`/api/seller/products/${productId}/publish`).expect(201);
  });

  afterAll(async () => {
    await prisma.reviewModerationEvent.deleteMany({ where: { review: { productId } } });
    await prisma.review.deleteMany({ where: { productId } });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentDeal.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.checkout.deleteMany({ where: { id: { in: checkoutIds } } });
    await prisma.idempotencyRecord.deleteMany({ where: { key: { in: idempotencyKeys } } });
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.embeddingJob.deleteMany({ where: { productId } });
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId } } });
    await prisma.productModerationEvent.deleteMany({ where: { productId } });
    await prisma.productVariant.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('гость видит пустой список, а отзыв без получения заказа запрещён', async () => {
    const list = await request(server).get(`/api/products/${productId}/reviews`).expect(200);
    expect(list.body).toEqual({ items: [], count: 0, average: null });

    const guest = await request(server)
      .get(`/api/products/${productId}/reviews/eligibility`)
      .expect(200);
    expect(guest.body).toEqual({ canReview: false, review: null });

    const beforePurchase = await buyer
      .get(`/api/products/${productId}/reviews/eligibility`)
      .expect(200);
    expect(beforePurchase.body).toEqual({ canReview: false, review: null });

    const forbidden = await buyer
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 5, text: 'Отличная вещь' })
      .expect(403);
    expect(forbidden.body.code).toBe('PURCHASE_REQUIRED');

    const missing = await request(server)
      .get('/api/products/00000000-0000-7000-8000-000000000000/reviews')
      .expect(404);
    expect(missing.body.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('после получения заказа отзыв создаётся и обновляется, чужой отзыв не подменить', async () => {
    await completePurchase(buyer, `reviews-buyer${suffix}`);

    const eligible = await buyer
      .get(`/api/products/${productId}/reviews/eligibility`)
      .expect(200);
    expect(eligible.body).toEqual({ canReview: true, review: null });

    const created = await buyer
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 5, text: '  Отличная работа  ' })
      .expect(200);
    expect(created.body).toMatchObject({
      authorName: 'A.',
      rating: 5,
      text: 'Отличная работа',
      status: 'VISIBLE',
    });
    const reviewId = created.body.id as string;
    annaReviewId = reviewId;

    const updated = await buyer
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 3, text: 'Исправлено' })
      .expect(200);
    expect(updated.body).toMatchObject({
      id: reviewId,
      rating: 3,
      text: 'Исправлено',
      status: 'VISIBLE',
    });

    const list = await request(server).get(`/api/products/${productId}/reviews`).expect(200);
    expect(list.body.count).toBe(1);
    expect(list.body.average).toBe(3);
    expect(list.body.items[0]).toMatchObject({ id: reviewId, authorName: 'A.', rating: 3 });
    expect(list.body.items[0]).not.toHaveProperty('authorUserId');
    expect(list.body.items[0]).not.toHaveProperty('orderId');
    expect(list.body.items[0]).not.toHaveProperty('shopId');
    expect(list.body.items[0]).not.toHaveProperty('status');

    const own = await buyer.get(`/api/products/${productId}/reviews/eligibility`).expect(200);
    expect(own.body).toMatchObject({
      canReview: true,
      review: { id: reviewId, rating: 3, text: 'Исправлено', status: 'VISIBLE' },
    });

    const stranger = await other
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 5 })
      .expect(403);
    expect(stranger.body.code).toBe('PURCHASE_REQUIRED');
  });

  it('второй покупатель и скрытие модератором меняют среднюю, правка не возвращает отзыв', async () => {
    await completePurchase(other, `reviews-other${suffix}`);
    const second = await other
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 5, text: 'Тоже понравилось' })
      .expect(200);
    expect(second.body).toMatchObject({ authorName: 'B.', rating: 5, status: 'VISIBLE' });
    otherReviewId = second.body.id as string;

    const beforeHide = await request(server)
      .get(`/api/products/${productId}/reviews`)
      .expect(200);
    expect(beforeHide.body.count).toBe(2);
    expect(beforeHide.body.average).toBe(4);

    const hidden = await moderator
      .post(`/api/admin/reviews/${annaReviewId}/hide`)
      .send({ internalReason: 'не по теме товара' })
      .expect(201);
    expect(hidden.body).toMatchObject({ id: annaReviewId, status: 'HIDDEN' });

    const afterHide = await request(server)
      .get(`/api/products/${productId}/reviews`)
      .expect(200);
    expect(afterHide.body.count).toBe(1);
    expect(afterHide.body.average).toBe(5);
    expect(afterHide.body.items[0].authorName).toBe('B.');

    // Автор видит свой скрытый отзыв и может его поправить, но статус остаётся HIDDEN.
    const own = await buyer.get(`/api/products/${productId}/reviews/eligibility`).expect(200);
    expect(own.body).toMatchObject({
      canReview: true,
      review: { id: annaReviewId, status: 'HIDDEN' },
    });
    const edited = await buyer
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 3, text: 'Правка скрытого отзыва' })
      .expect(200);
    expect(edited.body).toMatchObject({ status: 'HIDDEN', text: 'Правка скрытого отзыва' });

    const stillHidden = await request(server)
      .get(`/api/products/${productId}/reviews`)
      .expect(200);
    expect(stillHidden.body.count).toBe(1);
    expect(stillHidden.body.average).toBe(5);

    const noReason = await moderator
      .post(`/api/admin/reviews/${annaReviewId}/restore`)
      .send({})
      .expect(422);
    expect(noReason.body.code).toBe('MODERATION_REASON_REQUIRED');

    const forbidden = await buyer
      .post(`/api/admin/reviews/${annaReviewId}/hide`)
      .send({ internalReason: 'сам себя' })
      .expect(403);
    expect(forbidden.body.code).toBe('ROLE_REQUIRED');

    const restored = await moderator
      .post(`/api/admin/reviews/${annaReviewId}/restore`)
      .send({ internalReason: 'проверено вручную' })
      .expect(201);
    expect(restored.body.status).toBe('VISIBLE');

    const afterRestore = await request(server)
      .get(`/api/products/${productId}/reviews`)
      .expect(200);
    expect(afterRestore.body.count).toBe(2);
    expect(afterRestore.body.average).toBe(4);

    const missing = await moderator
      .post('/api/admin/reviews/00000000-0000-7000-8000-000000000000/hide')
      .send({ internalReason: 'спам' })
      .expect(404);
    expect(missing.body.code).toBe('REVIEW_NOT_FOUND');
  });

  it('мои отзывы: гость 401, покупатель видит только свои записи', async () => {
    await request(server).get('/api/me/reviews').expect(401);

    const annaList = await buyer.get('/api/me/reviews').expect(200);
    expect(annaList.body).toHaveLength(1);
    expect(annaList.body[0]).toMatchObject({
      id: annaReviewId,
      productId,
      productTitle: 'Ваза для отзывов',
      productSlug,
      shopId,
      shopName: 'Мастерская отзывов',
      shopSlug,
      rating: 3,
      text: 'Правка скрытого отзыва',
      status: 'VISIBLE',
    });
    expect(annaList.body[0]).not.toHaveProperty('authorUserId');
    expect(annaList.body[0]).not.toHaveProperty('orderId');

    const otherList = await other.get('/api/me/reviews').expect(200);
    expect(otherList.body).toHaveLength(1);
    expect(otherList.body[0]).toMatchObject({
      id: otherReviewId,
      rating: 5,
      status: 'VISIBLE',
    });
  });

  it('список модерации: права, скрытые по умолчанию, курсор и возврат из списка', async () => {
    await request(server).get('/api/admin/reviews').expect(401);
    await buyer.get('/api/admin/reviews').expect(403);

    const badStatus = await moderator.get('/api/admin/reviews?status=DELETED').expect(422);
    expect(badStatus.body.code).toBe('VALIDATION_ERROR');

    const badCursor = await moderator.get('/api/admin/reviews?cursor=not-a-cursor').expect(422);
    expect(badCursor.body.code).toBe('INVALID_CURSOR');

    await moderator
      .post(`/api/admin/reviews/${annaReviewId}/hide`)
      .send({ internalReason: 'повторное скрытие' })
      .expect(201);
    await moderator
      .post(`/api/admin/reviews/${otherReviewId}/hide`)
      .send({ internalReason: 'спам в отзыве' })
      .expect(201);

    // Автор видит свой скрытый отзыв в «Моих отзывах» — со статусом HIDDEN.
    const mineHidden = await buyer.get('/api/me/reviews').expect(200);
    expect(mineHidden.body).toHaveLength(1);
    expect(mineHidden.body[0]).toMatchObject({
      id: annaReviewId,
      productTitle: 'Ваза для отзывов',
      status: 'HIDDEN',
    });

    // По умолчанию список отдаёт скрытые; `limit=1` проверяет keyset-курсор.
    const firstPage = await moderator.get('/api/admin/reviews?limit=1').expect(200);
    expect(firstPage.body.items).toHaveLength(1);
    expect(typeof firstPage.body.nextCursor).toBe('string');
    const secondPage = await moderator
      .get(
        `/api/admin/reviews?limit=1&cursor=${encodeURIComponent(firstPage.body.nextCursor as string)}`,
      )
      .expect(200);
    expect(secondPage.body.items).toHaveLength(1);
    expect(secondPage.body.nextCursor).toBeNull();

    const hiddenItems = [
      ...(firstPage.body.items as Array<Record<string, unknown>>),
      ...(secondPage.body.items as Array<Record<string, unknown>>),
    ];
    expect(hiddenItems.map((item) => item.id).sort()).toEqual(
      [annaReviewId, otherReviewId].sort(),
    );
    const anna = hiddenItems.find((item) => item.id === annaReviewId);
    expect(anna).toMatchObject({
      productId,
      productTitle: 'Ваза для отзывов',
      shopId,
      shopName: 'Мастерская отзывов',
      authorName: 'A.',
      rating: 3,
      text: 'Правка скрытого отзыва',
      status: 'HIDDEN',
    });
    expect(anna).not.toHaveProperty('authorUserId');
    expect(anna).not.toHaveProperty('orderId');
    expect(anna?.lastEvent).toMatchObject({
      action: 'HIDE',
      internalReason: 'повторное скрытие',
      publicMessage: null,
      actorUserId: moderatorUserId,
    });

    const visibleBefore = await moderator.get('/api/admin/reviews?status=VISIBLE').expect(200);
    const visibleBeforeIds = (visibleBefore.body.items as Array<{ id: string }>).map(
      (item) => item.id,
    );
    expect(visibleBeforeIds).not.toContain(annaReviewId);
    expect(visibleBeforeIds).not.toContain(otherReviewId);

    await moderator
      .post(`/api/admin/reviews/${otherReviewId}/restore`)
      .send({ internalReason: 'ошибка модератора' })
      .expect(201);

    const hiddenAfter = await moderator.get('/api/admin/reviews').expect(200);
    const hiddenAfterIds = (hiddenAfter.body.items as Array<{ id: string }>).map(
      (item) => item.id,
    );
    expect(hiddenAfterIds).toContain(annaReviewId);
    expect(hiddenAfterIds).not.toContain(otherReviewId);

    const visibleAfter = await moderator.get('/api/admin/reviews?status=VISIBLE').expect(200);
    const other = (visibleAfter.body.items as Array<Record<string, unknown>>).find(
      (item) => item.id === otherReviewId,
    );
    expect(other).toMatchObject({
      status: 'VISIBLE',
      lastEvent: { action: 'RESTORE', internalReason: 'ошибка модератора' },
    });

    // Возвращаем второй отзыв в витрину, чтобы следующие проверки шли по чистому состоянию.
    await moderator
      .post(`/api/admin/reviews/${annaReviewId}/restore`)
      .send({ internalReason: 'проверка завершена' })
      .expect(201);
  });

  it('валидация оценки и текста, скрытый товар не показывает отзывы', async () => {
    const badRating = await buyer
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 6, text: 'Слишком много' })
      .expect(422);
    expect(badRating.body.code).toBe('VALIDATION_ERROR');

    const longText = await buyer
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 5, text: 'а'.repeat(2001) })
      .expect(422);
    expect(longText.body.code).toBe('VALIDATION_ERROR');

    const hiddenProduct = await moderator
      .post(`/api/admin/products/${productId}/hide`)
      .send({
        internalReason: 'проверка скрытия',
        publicMessage: 'Товар временно скрыт',
      })
      .expect(201);
    expect(hiddenProduct.body.product.moderationHiddenAt).not.toBeNull();

    const list = await request(server).get(`/api/products/${productId}/reviews`).expect(404);
    expect(list.body.code).toBe('PRODUCT_NOT_FOUND');
    await request(server)
      .get(`/api/products/${productId}/reviews/eligibility`)
      .expect(404);
    await buyer
      .put(`/api/products/${productId}/reviews`)
      .send({ rating: 5, text: 'Попытка после скрытия' })
      .expect(404);

    // Скрытый товар остаётся в «Моих отзывах», но без названия и адреса карточки.
    const mine = await buyer.get('/api/me/reviews').expect(200);
    expect(mine.body[0]).toMatchObject({
      id: annaReviewId,
      productTitle: null,
      productSlug: null,
      status: 'VISIBLE',
    });
  });
});
