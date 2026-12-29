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
  const session = await registerUser(agent, email);
  const shop = await agent.post('/api/shops').send({ name: `Мастерская ${slug}`, slug }).expect(201);
  await approveShop(app, shop.body.shop.id);
  accountIds.push(session.userId);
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

    const logged = await registerUser(buyer, `e2e-cart-buyer${suffix}@example.com`);
    buyerId = logged.userId;
    accountIds.push(buyerId);

    const otherLogin = await registerUser(other, `e2e-cart-other${suffix}@example.com`);
    accountIds.push(otherLogin.userId);
  });

  afterAll(async () => {
    await prisma.guestCart.deleteMany({
      where: { items: { some: { variantId: { in: [variant1Id, variant2Id] } } } },
    });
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

  it('гость собирает корзину без входа по cookie гостевой корзины', async () => {
    const empty = await request(server).get('/api/cart').expect(200);
    expect(empty.body).toMatchObject({
      items: [],
      groups: [],
      itemsTotalMinor: 0,
      hasUnavailable: false,
      ordersCount: 0,
      ordersWarning: null,
      changes: [],
      requiresPriceConfirmation: false,
    });

    const guest = request.agent(server);
    const added = await guest
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 1 })
      .expect(200);
    expect(added.body.items).toHaveLength(1);
    expect(added.body.items[0]).toMatchObject({
      variantId: variant1Id,
      qty: 1,
      priceMinorAdded: 450_000,
      priceChanged: false,
    });

    const again = await guest.get('/api/cart').expect(200);
    expect(again.body.items).toHaveLength(1);

    // Без cookie гостевой корзины чужие позиции не видны.
    const stranger = await request(server).get('/api/cart').expect(200);
    expect(stranger.body.items).toEqual([]);
  });

  it('после входа гостевая корзина сливается с пользовательской в пределах остатка', async () => {
    const guest = request.agent(server);
    await guest.post('/api/cart/items').send({ variantId: variant1Id, qty: 2 }).expect(200);
    await guest.post('/api/cart/items').send({ variantId: variant2Id, qty: 1 }).expect(200);

    const merged = await registerUser(guest, `e2e-cart-merge${suffix}@example.com`);
    accountIds.push(merged.userId);

    // У пользователя уже была одна штука первого товара: дубли суммируются.
    await guest.post('/api/cart/items').send({ variantId: variant1Id, qty: 1 }).expect(200);
    const result = await guest.post('/api/cart/merge').expect(200);

    const first = result.body.items.find(
      (item: { variantId: string }) => item.variantId === variant1Id,
    );
    const second = result.body.items.find(
      (item: { variantId: string }) => item.variantId === variant2Id,
    );
    expect(first).toMatchObject({ qty: 3 });
    expect(second).toMatchObject({ qty: 1 });
    expect(result.body.ordersCount).toBe(2);
    expect(result.body.ordersWarning).toContain('2 заказа от 2 брендов');

    // Гостевая корзина удалена: повторное слияние ничего не добавляет.
    const repeated = await guest.post('/api/cart/merge').expect(200);
    expect(
      repeated.body.items.find((item: { variantId: string }) => item.variantId === variant1Id),
    ).toMatchObject({ qty: 3 });

    await guest.delete('/api/cart').expect(204);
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
      expect(first).toMatchObject({ isAvailable: false, change: 'PRODUCT_GONE' });
      expect(hidden.body.hasUnavailable).toBe(true);
      expect(hidden.body.changes.map((change: { kind: string }) => change.kind)).toContain(
        'PRODUCT_GONE',
      );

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
    ).toMatchObject({ isAvailable: true, change: null });
  });

  it('показывает изменение цены и требует подтверждения (E-04)', async () => {
    await prisma.productVariant.update({
      where: { id: variant1Id },
      data: { priceMinor: 500_000 },
    });
    try {
      const changed = await buyer.get('/api/cart').expect(200);
      const first = changed.body.items.find(
        (item: { variantId: string }) => item.variantId === variant1Id,
      );
      expect(first).toMatchObject({
        priceMinorAdded: 450_000,
        priceMinorSnapshot: 500_000,
        priceMinorCurrent: 500_000,
        priceChanged: true,
        change: 'PRICE_CHANGED',
      });
      expect(changed.body.requiresPriceConfirmation).toBe(true);
      expect(changed.body.changes).toContainEqual(
        expect.objectContaining({
          kind: 'PRICE_CHANGED',
          priceMinorAdded: 450_000,
          priceMinorCurrent: 500_000,
        }),
      );

      const confirmed = await buyer.post('/api/cart/confirm-prices').send({}).expect(200);
      expect(confirmed.body.requiresPriceConfirmation).toBe(false);
      expect(
        confirmed.body.items.find((item: { variantId: string }) => item.variantId === variant1Id),
      ).toMatchObject({ priceMinorAdded: 500_000, priceChanged: false });
    } finally {
      await prisma.productVariant.update({
        where: { id: variant1Id },
        data: { priceMinor: 450_000 },
      });
    }
  });

  it('не даёт добавить больше остатка', async () => {
    const response = await buyer
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 5 })
      .expect(409);
    expect(response.body.code).toBe('QTY_EXCEEDS_STOCK');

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
      groups: [],
      itemsTotalMinor: 0,
      hasUnavailable: false,
      ordersCount: 0,
      ordersWarning: null,
      changes: [],
      requiresPriceConfirmation: false,
    });
  });
});