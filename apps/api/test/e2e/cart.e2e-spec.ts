import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-cart-cat${suffix}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let buyer: Agent;
let other: Agent;
let buyerId = '';
const accountIds: string[] = [];
const shopIds: string[] = [];
const productIds: string[] = [];
let categoryId = '';
let product1Id = '';
let product2Id = '';
let variant1Id = '';
let variant2Id = '';
let item1Id = '';
let item2Id = '';

function productBody(slug: string, priceMinor: number): unknown {
  return {
    categoryId,
    slug,
    title: `Плед ${slug}`,
    description: 'Тёплый плед крупной вязки',
    materials: ['шерсть'],
    tags: ['уют'],
    imageUrls: [`https://example.com/${slug}.webp`],
    variants: [{ title: 'Серый 130x170', priceMinor, stockQty: 5 }],
  };
}

async function loginSeller(agent: Agent, email: string, slug: string): Promise<string> {
  const login = await agent.post('/api/auth/dev-login').send({ email }).expect(200);
  const shop = await agent.post('/api/shops').send({ name: `Мастерская ${slug}`, slug }).expect(201);
  accountIds.push(login.body.user.userId);
  shopIds.push(shop.body.shop.id);
  return shop.body.shop.id;
}

async function createAndPublish(agent: Agent, slug: string, priceMinor: number) {
  const created = await agent
    .post('/api/seller/products')
    .send(productBody(slug, priceMinor))
    .expect(201);
  await agent.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
  productIds.push(created.body.id);
  return {
    productId: created.body.id as string,
    variantId: created.body.variants[0].id as string,
  };
}

describe('Этап 5: корзина', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: {
        slug: categorySlug,
        name: 'E2E корзина',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    const seller1 = request.agent(server);
    const seller2 = request.agent(server);
    buyer = request.agent(server);
    other = request.agent(server);

    await loginSeller(seller1, `e2e-cart-seller1${suffix}@example.com`, `e2e-cart-shop1${suffix}`);
    await loginSeller(seller2, `e2e-cart-seller2${suffix}@example.com`, `e2e-cart-shop2${suffix}`);

    const first = await createAndPublish(seller1, `cart-pled-a${suffix}`, 450_000);
    const second = await createAndPublish(seller2, `cart-pled-b${suffix}`, 300_000);
    product1Id = first.productId;
    variant1Id = first.variantId;
    product2Id = second.productId;
    variant2Id = second.variantId;

    const logged = await buyer
      .post('/api/auth/dev-login')
      .send({ email: `e2e-cart-buyer${suffix}@example.com` })
      .expect(200);
    buyerId = logged.body.user.userId;
    accountIds.push(buyerId);

    const otherLogin = await other
      .post('/api/auth/dev-login')
      .send({ email: `e2e-cart-other${suffix}@example.com` })
      .expect(200);
    accountIds.push(otherLogin.body.user.userId);
  });

  afterAll(async () => {
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId: { in: productIds } } } });
    await prisma.stockReservation.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('гость получает 401 на чтение и изменение корзины', async () => {
    const read = await request(server).get('/api/cart').expect(401);
    expect(read.body.code).toBe('UNAUTHORIZED');

    const write = await request(server)
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 1 })
      .expect(401);
    expect(write.body.code).toBe('UNAUTHORIZED');
  });
it('добавляет товар со снимками и увеличивает количество повторным добавлением', async () => {
    const added = await buyer
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 2 })
      .expect(200);

    expect(added.body).toMatchObject({
      currency: 'RUB',
      itemsTotalMinor: 900_000,
      hasUnavailable: false,
    });
    expect(added.body.items).toHaveLength(1);
    expect(added.body.items[0]).toMatchObject({
      productId: product1Id,
      variantId: variant1Id,
      qty: 2,
      title: `Плед cart-pled-a${suffix}`,
      variantTitle: 'Серый 130x170',
      priceMinorSnapshot: 450_000,
      isAvailable: true,
      coverUrl: `https://example.com/cart-pled-a${suffix}.webp`,
    });
    expect(added.body.items[0].productSlug).toBe(`cart-pled-a${suffix}`);
    expect(typeof added.body.items[0].shopSlug).toBe('string');
    expect(added.body.items[0].shopName).toContain('Мастерская');
    item1Id = added.body.items[0].id;

    const increased = await buyer
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 1 })
      .expect(200);
    expect(increased.body.items[0].qty).toBe(3);
    expect(increased.body.itemsTotalMinor).toBe(1_350_000);

    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variant1Id },
      select: { reservedQty: true },
    });
    expect(variant.reservedQty).toBe(0);
  });

  it('держит в корзине товары из двух мастерских', async () => {
    const added = await buyer
      .post('/api/cart/items')
      .send({ variantId: variant2Id, qty: 1 })
      .expect(200);

    expect(added.body.items).toHaveLength(2);
    expect(new Set(added.body.items.map((item: { shopId: string }) => item.shopId)).size).toBe(2);
    expect(added.body.itemsTotalMinor).toBe(1_650_000);
    item2Id = added.body.items.find(
      (item: { productId: string }) => item.productId === product2Id,
    ).id;
    expect(item2Id).toBeTruthy();
  });

  it('меняет количество, проверяет лимит и неизвестный вариант', async () => {
    const patched = await buyer
      .patch(`/api/cart/items/${item1Id}`)
      .send({ qty: 1 })
      .expect(200);
    expect(patched.body.items.find((item: { id: string }) => item.id === item1Id).qty).toBe(1);

    const tooMany = await buyer
      .patch(`/api/cart/items/${item1Id}`)
      .send({ qty: 11 })
      .expect(422);
    expect(tooMany.body.code).toBe('VALIDATION_ERROR');

    const zero = await buyer
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 0 })
      .expect(422);
    expect(zero.body.code).toBe('VALIDATION_ERROR');

    const unknown = await buyer
      .post('/api/cart/items')
      .send({ variantId: '0199a0b1-c2d3-7456-8899-aabbccddeeff', qty: 1 })
      .expect(404);
    expect(unknown.body.code).toBe('VARIANT_NOT_FOUND');
  });

  it('скрытый товар помечается недоступным и не блокирует остальную корзину', async () => {
    await prisma.product.update({ where: { id: product1Id }, data: { isHidden: true } });
    try {
      const hidden = await buyer.get('/api/cart').expect(200);
      const first = hidden.body.items.find(
        (item: { productId: string }) => item.productId === product1Id,
      );
      expect(first).toMatchObject({ isAvailable: false });
      expect(hidden.body.hasUnavailable).toBe(true);

      const again = await buyer.get('/api/cart').expect(200);
      expect(
        again.body.items.find((item: { productId: string }) => item.productId === product1Id),
      ).toMatchObject({ isAvailable: false });
    } finally {
      await prisma.product.update({ where: { id: product1Id }, data: { isHidden: false } });
    }

    const restored = await buyer.get('/api/cart').expect(200);
    expect(
      restored.body.items.find((item: { productId: string }) => item.productId === product1Id),
    ).toMatchObject({ isAvailable: true });
  });
it('не даёт добавить больше остатка', async () => {
    const response = await buyer
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 5 })
      .expect(409);
    expect(response.body.code).toBe('OUT_OF_STOCK');

    const cart = await buyer.get('/api/cart').expect(200);
    expect(cart.body.items.find((item: { id: string }) => item.id === item1Id).qty).toBe(1);
  });

  it('чужой пользователь не видит и не удаляет позицию', async () => {
    const foreignCart = await other.get('/api/cart').expect(200);
    expect(foreignCart.body.items).toEqual([]);

    const foreignDelete = await other
      .delete(`/api/cart/items/${item1Id}`)
      .expect(404);
    expect(foreignDelete.body.code).toBe('CART_ITEM_NOT_FOUND');
  });

  it('удаляет позицию и очищает корзину', async () => {
    const removed = await buyer
      .delete(`/api/cart/items/${item1Id}`)
      .expect(200);
    expect(removed.body.items.some((item: { id: string }) => item.id === item1Id)).toBe(false);
    expect(removed.body.items).toHaveLength(1);

    const cleared = await buyer.delete('/api/cart').expect(204);
    expect(cleared.text).toBe('');

    const empty = await buyer.get('/api/cart').expect(200);
    expect(empty.body).toEqual({
      currency: 'RUB',
      items: [],
      itemsTotalMinor: 0,
      hasUnavailable: false,
    });
  });
});