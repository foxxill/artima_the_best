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
const categorySlug = `e2e-sf-cat${suffix}`;
const shopSlug = `e2e-sf-shop${suffix}`;
const brandEmail = `e2e-sf-brand${suffix}@example.com`;
const editorEmail = `e2e-sf-editor${suffix}@example.com`;
const moderatorEmail = `e2e-sf-moderator${suffix}@example.com`;
const collectionSlug = `e2e-sf${suffix}`;
const productSlugs = [`kruzhka${suffix}`, `tarelka${suffix}`];
const productTitles = ['Кружка керамическая', 'Тарелка глиняная'];

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let editor: Agent;
let moderator: Agent;
let categoryId = '';
let shopId = '';
let collectionId = '';
const productIds: string[] = [];
const accountIds: string[] = [];

describe('Этап 4.6: главная и витринные слоты', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E витрина', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    editor = request.agent(server);
    moderator = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const editorSession = await registerUser(editor, editorEmail);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    accountIds.push(brandSession.userId, editorSession.userId, moderatorSession.userId);

    await prisma.accountRole.createMany({
      data: [
        { accountId: editorSession.userId, role: 'EDITOR' },
        { accountId: moderatorSession.userId, role: 'MODERATOR' },
      ],
    });

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская витрины', slug: shopSlug, city: 'Тула', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);
    await prisma.shop.update({ where: { id: shopId }, data: { approvedAt: new Date() } });

    for (const [index, productSlug] of productSlugs.entries()) {
      const created = await brand
        .post('/api/seller/products')
        .send({
          categoryId,
          slug: productSlug,
          title: productTitles[index] ?? 'Товар',
          description: 'Товар для проверки витринных слотов.',
          materials: ['глина'],
          tags: ['лимит'],
          imageUrls: [`https://example.com/${productSlug}.webp`],
          variants: [{ title: 'Основной', priceMinor: 100_000 + index * 10_000, stockQty: 5 }],
        })
        .expect(201);
      productIds.push(created.body.id);
      await brand.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
    }

    const collection = await editor
      .post('/api/admin/collections')
      .send({
        slug: collectionSlug,
        title: 'Витрина недели',
        description: 'Подборка для главной',
        curatorName: 'Анна, редактор',
      })
      .expect(201);
    collectionId = collection.body.id;
    await editor
      .put(`/api/admin/collections/${collectionId}/items`)
      .send({ productIds })
      .expect(200);
    await editor.post(`/api/admin/collections/${collectionId}/publish`).expect(201);
  });

  afterAll(async () => {
    await prisma.storefrontSlot.deleteMany({ where: { createdByUserId: { in: accountIds } } });
    await prisma.editorialSelection.deleteMany({ where: { targetId: { in: productIds } } });
    await prisma.notificationOutbox.deleteMany({
      where: { idempotencyKey: { contains: runId } },
    });
    await prisma.collection.deleteMany({ where: { slug: { contains: runId } } });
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
    await prisma.product.deleteMany({ where: { shopId } });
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

  it('редактор наполняет главную слотами, модератор получает 403', async () => {
    const forbidden = await moderator
      .put('/api/admin/storefronts/home')
      .send({ slots: [] })
      .expect(403);
    expect(forbidden.body.code).toBe('ROLE_REQUIRED');

    const saved = await editor
      .put('/api/admin/storefronts/home')
      .send({
        slots: [
          { targetType: 'COLLECTION', targetId: collectionId, title: 'Выбор редакции' },
          { targetType: 'PRODUCT', targetId: productIds[0] },
          { targetType: 'BRAND', targetId: shopId },
          { targetType: 'CATEGORY', targetId: categorySlug },
        ],
      })
      .expect(200);
    expect(saved.body.place).toBe('HOME');
    expect(saved.body.slots.map((slot: { position: number }) => slot.position)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(saved.body.slots[0]).toMatchObject({
      targetType: 'COLLECTION',
      targetTitle: 'Витрина недели',
      title: 'Выбор редакции',
      isActive: true,
    });

    const home = await request(server).get('/api/home').expect(200);
    expect(home.body.slots.map((slot: { target: { type: string } }) => slot.target.type)).toEqual([
      'COLLECTION',
      'PRODUCT',
      'BRAND',
      'CATEGORY',
    ]);
    expect(home.body.slots[0]).toMatchObject({
      title: 'Выбор редакции',
      target: { type: 'COLLECTION', collection: { slug: collectionSlug } },
    });
    expect(home.body.slots[1]).toMatchObject({
      target: { type: 'PRODUCT', product: { id: productIds[0] } },
    });
    expect(home.body.slots[2]).toMatchObject({
      target: { type: 'BRAND', brand: { slug: shopSlug } },
    });
    expect(home.body.slots[3]).toMatchObject({
      target: { type: 'CATEGORY', category: { slug: categorySlug } },
    });
    expect(home.body.fallback).toEqual({ newProducts: [], newBrands: [], collections: [] });
  });

  it('источник PROMO и недоступный объект отклоняются (D-14)', async () => {
    const promo = await editor
      .put('/api/admin/storefronts/home')
      .send({ slots: [{ source: 'PROMO', targetType: 'PRODUCT', targetId: productIds[0] }] })
      .expect(422);
    expect(promo.body.code).toBe('SLOT_SOURCE_INVALID');

    const unavailable = await editor
      .put('/api/admin/storefronts/home')
      .send({ slots: [{ targetType: 'PRODUCT', targetId: 'net-takogo-tovara' }] })
      .expect(422);
    expect(unavailable.body.code).toBe('SLOT_TARGET_UNAVAILABLE');
  });

  it('скрытый товар выпадает из слота, остальные блоки остаются', async () => {
    const hiddenId = productIds[0] ?? '';
    await moderator
      .post(`/api/admin/products/${hiddenId}/hide`)
      .send({
        internalReason: 'фото не соответствуют товару',
        publicMessage: 'Фото не соответствуют товару',
      })
      .expect(201);

    const home = await request(server).get('/api/home').expect(200);
    const types = (home.body.slots as Array<{ target: { type: string } }>).map(
      (slot) => slot.target.type,
    );
    expect(types).toEqual(['COLLECTION', 'BRAND', 'CATEGORY']);

    const admin = await editor.get('/api/admin/storefronts/home').expect(200);
    const hiddenSlot = (admin.body.slots as Array<Record<string, unknown>>).find(
      (slot) => slot.targetId === hiddenId,
    );
    expect(hiddenSlot?.targetTitle).toBeNull();
    expect(hiddenSlot?.isActive).toBe(false);
  });

  it('пустой слот не ломает страницу: включается фолбэк', async () => {
    await editor.put('/api/admin/storefronts/home').send({ slots: [] }).expect(200);

    const home = await request(server).get('/api/home').expect(200);
    expect(home.body.slots).toEqual([]);
    expect(
      (home.body.fallback.newProducts as Array<{ id: string }>).map((item) => item.id),
    ).toContain(productIds[1]);
    expect(
      (home.body.fallback.newBrands as Array<{ shop: { slug: string } }>).map(
        (item) => item.shop.slug,
      ),
    ).toContain(shopSlug);
    expect(
      (home.body.fallback.collections as Array<{ slug: string }>).map((item) => item.slug),
    ).toContain(collectionSlug);
  });

  it('слоты категории: раздел обязателен и должен существовать', async () => {
    const missing = await editor.put('/api/admin/storefronts/category').send({ slots: [] }).expect(422);
    expect(missing.body.code).toBe('VALIDATION_ERROR');

    const unknown = await editor
      .put('/api/admin/storefronts/category?category=net-takoy-kategorii')
      .send({ slots: [] })
      .expect(404);
    expect(unknown.body.code).toBe('CATEGORY_NOT_FOUND');

    const saved = await editor
      .put(`/api/admin/storefronts/category?category=${categorySlug}`)
      .send({ slots: [{ targetType: 'CATEGORY', targetId: categorySlug }] })
      .expect(200);
    expect(saved.body.place).toBe('CATEGORY');
    expect(saved.body.categorySlug).toBe(categorySlug);
    expect(saved.body.slots).toHaveLength(1);

    const admin = await editor
      .get(`/api/admin/storefronts/category?category=${categorySlug}`)
      .expect(200);
    expect(admin.body.slots[0]).toMatchObject({
      targetType: 'CATEGORY',
      targetTitle: 'E2E витрина',
      isActive: true,
    });
  });

  it('слот вне периода не показывается на главной, в админке помечен неактивным', async () => {
    const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    await editor
      .put('/api/admin/storefronts/home')
      .send({ slots: [{ targetType: 'PRODUCT', targetId: productIds[1], startsAt }] })
      .expect(200);

    const home = await request(server).get('/api/home').expect(200);
    expect(home.body.slots).toEqual([]);
    expect(home.body.fallback.newProducts.length).toBeGreaterThanOrEqual(1);

    const admin = await editor.get('/api/admin/storefronts/home').expect(200);
    expect(admin.body.slots[0]).toMatchObject({ isActive: false });
  });
});
