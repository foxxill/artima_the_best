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
const categorySlug = `e2e-archive-cat${suffix}`;
const shopSlug = `e2e-archive-shop${suffix}`;

type Agent = ReturnType<typeof request.agent>;

interface SellerProductBody {
  readonly id: string;
  readonly slug: string;
  readonly status: string;
  readonly variants: readonly { readonly id: string }[];
}

interface ErrorBody {
  readonly code: string;
  readonly details?: {
    readonly productId?: string;
    readonly reason?: string;
    readonly archiveUrl?: string;
    readonly shop?: { readonly slug: string; readonly name: string };
  };
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let buyer: Agent;
let shopId = '';
let categoryId = '';
const accountIds: string[] = [];
const productIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    categoryId,
    title: `Товар архива ${runId}`,
    description: 'Описание товара для проверки архива, удаления и страницы «Продано».',
    materials: ['глина'],
    tags: [],
    imageUrls: [],
    variants: [{ title: 'Основной', priceMinor: 150_000, stockQty: 2 }],
    ...overrides,
  };
}

async function createProduct(overrides: Record<string, unknown> = {}): Promise<SellerProductBody> {
  const response = await brand.post('/api/seller/products').send(payload(overrides)).expect(201);
  productIds.push(response.body.id as string);
  return response.body as SellerProductBody;
}

async function createAndPublish(
  overrides: Record<string, unknown> = {},
): Promise<SellerProductBody> {
  const product = await createProduct(overrides);
  await brand.post(`/api/seller/products/${product.id}/publish`).expect(201);
  return product;
}

/** Покупка с самовывозом: в тестах `PAYMENT_FAKE_MODE=auto`, заказ сразу `PAID`. */
async function buy(product: SellerProductBody): Promise<void> {
  const variantId = product.variants[0].id;
  await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);

  const key = `archive-checkout${suffix}-${product.id}`;
  idempotencyKeys.push(key);
  const response = await buyer
    .post('/api/checkout')
    .set('Idempotency-Key', key)
    .send({
      contactName: 'Покупатель архива',
      contactPhone: '+7 900 555-66-77',
      delivery: [{ shopId, method: 'pickup' }],
    })
    .expect(201);

  checkoutIds.push(response.body.checkoutId as string);
  for (const order of response.body.orders as { id: string }[]) {
    orderIds.push(order.id);
  }
}

describe('Этап 2.5 программы: архив, удаление, страница «Продано»', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E архив', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    const brandSession = await registerUser(brand, `e2e-archive-brand${suffix}@example.com`);
    accountIds.push(brandSession.userId);
    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская архива', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);

    buyer = request.agent(server);
    const buyerSession = await registerUser(buyer, `e2e-archive-buyer${suffix}@example.com`);
    accountIds.push(buyerSession.userId);
  });

  afterAll(async () => {
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.favorite.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.brandFollow.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentDeal.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.checkout.deleteMany({ where: { id: { in: checkoutIds } } });
    await prisma.idempotencyRecord.deleteMany({ where: { key: { in: idempotencyKeys } } });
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
    await prisma.productAttribute.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productImage.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { shopId } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.searchCategory.deleteMany({ where: { slug: categorySlug } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });


  it('черновик удаляется и исчезает из кабинета и витрины', async () => {
    const draft = await createProduct({ slug: `arch-draft${suffix}` });

    await brand.delete(`/api/seller/products/${draft.id}`).expect(204);

    const list = await brand.get('/api/seller/products').expect(200);
    expect((list.body as { id: string }[]).map((item) => item.id)).not.toContain(draft.id);

    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${draft.slug}`)
      .expect(404);
    expect((card.body as ErrorBody).code).toBe('PRODUCT_NOT_FOUND');
  });

  it('опубликованный и архивный товар не удаляются — 412', async () => {
    const published = await createAndPublish({ slug: `arch-pub${suffix}` });

    const forbidden = await brand.delete(`/api/seller/products/${published.id}`).expect(412);
    expect((forbidden.body as ErrorBody).code).toBe('INVALID_STATUS_TRANSITION');

    await brand.post(`/api/seller/products/${published.id}/archive`).expect(201);
    const archived = await brand.delete(`/api/seller/products/${published.id}`).expect(412);
    expect((archived.body as ErrorBody).code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('черновик с заказом не удаляется — 409 PRODUCT_HAS_ORDERS', async () => {
    const product = await createAndPublish({ slug: `arch-ordered${suffix}` });
    await buy(product);
    await brand.post(`/api/seller/products/${product.id}/unpublish`).expect(201);

    const response = await brand.delete(`/api/seller/products/${product.id}`).expect(409);
    expect((response.body as ErrorBody).code).toBe('PRODUCT_HAS_ORDERS');
  });

  it('проданный единственный экземпляр уходит в архив и получает страницу «Продано»', async () => {
    const product = await createAndPublish({
      slug: `arch-single${suffix}`,
      availabilityMode: 'ONE_OF_A_KIND',
      variants: [{ title: 'Единственный', priceMinor: 300_000, stockQty: 1 }],
    });

    await buy(product);

    const list = await brand.get('/api/seller/products').expect(200);
    const sold = (list.body as { id: string; status: string }[]).find(
      (item) => item.id === product.id,
    );
    expect(sold?.status).toBe('ARCHIVED');

    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${product.slug}`)
      .expect(410);
    const gone = card.body as ErrorBody;
    expect(gone.code).toBe('PRODUCT_GONE');
    expect(gone.details).toMatchObject({
      productId: product.id,
      reason: 'ARCHIVED',
      archiveUrl: `/archive/${product.slug}-${product.id}`,
      shop: { slug: shopSlug },
    });

    const archive = await request(server).get(`/api/archive/${product.id}`).expect(200);
    expect(archive.body).toMatchObject({
      id: product.id,
      slug: product.slug,
      sold: true,
      archivePath: `/archive/${product.slug}-${product.id}`,
      category: { slug: categorySlug },
      shop: { slug: shopSlug },
    });

    const similar = await request(server).get(`/api/products/${product.id}/similar`).expect(200);
    expect(Array.isArray(similar.body.items)).toBe(true);
  });


  it('скрытый товар и черновик отвечают 410 без ссылки на архив', async () => {
    const hidden = await createAndPublish({ slug: `arch-hidden${suffix}` });
    await brand
      .patch(`/api/seller/products/${hidden.id}/visibility`)
      .send({ isHidden: true })
      .expect(200);

    const hiddenCard = await request(server)
      .get(`/api/shops/${shopSlug}/products/${hidden.slug}`)
      .expect(410);
    const hiddenGone = hiddenCard.body as ErrorBody;
    expect(hiddenGone.code).toBe('PRODUCT_GONE');
    expect(hiddenGone.details).toMatchObject({ reason: 'UNAVAILABLE' });
    expect(hiddenGone.details?.archiveUrl).toBeUndefined();

    const draft = await createProduct({ slug: `arch-draft-gone${suffix}` });
    const draftCard = await request(server)
      .get(`/api/shops/${shopSlug}/products/${draft.slug}`)
      .expect(410);
    expect((draftCard.body as ErrorBody).code).toBe('PRODUCT_GONE');
  });

  it('архивная страница: ручной архив без продаж и 404 для недоступных', async () => {
    const manual = await createAndPublish({ slug: `arch-manual${suffix}` });
    await brand.post(`/api/seller/products/${manual.id}/archive`).expect(201);

    const archive = await request(server).get(`/api/archive/${manual.id}`).expect(200);
    expect(archive.body).toMatchObject({ sold: false });

    const draft = await createProduct({ slug: `arch-draft-404${suffix}` });
    await request(server).get(`/api/archive/${draft.id}`).expect(404);
    await request(server).get('/api/archive/0193a5b2-0000-7000-8000-000000000000').expect(404);
  });

  it('регресс: архивный товар недоступен в корзине и исчезает из избранного', async () => {
    const product = await createAndPublish({ slug: `arch-cart${suffix}` });
    const variantId = product.variants[0].id;
    await buyer.put(`/api/me/favorites/${product.id}`).expect(204);
    await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);

    await brand.post(`/api/seller/products/${product.id}/archive`).expect(201);

    const cart = await buyer.get('/api/cart').expect(200);
    const item = (cart.body.items as { variantId: string; isAvailable: boolean }[]).find(
      (entry) => entry.variantId === variantId,
    );
    expect(item?.isAvailable).toBe(false);
    expect(cart.body.hasUnavailable).toBe(true);

    const favorites = await buyer.get('/api/me/favorites').expect(200);
    expect((favorites.body as { id: string }[]).map((entry) => entry.id)).not.toContain(
      product.id,
    );
  });
});

