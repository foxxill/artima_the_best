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
const buyerEmail = `e2e-collections-buyer${suffix}@example.com`;
const otherEmail = `e2e-collections-other${suffix}@example.com`;
const brandEmail = `e2e-collections-brand${suffix}@example.com`;
const categorySlug = `e2e-collections-cat${suffix}`;
const shopSlug = `e2e-collections-shop${suffix}`;

type Agent = ReturnType<typeof request.agent>;

interface CollectionBody {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly itemCount: number;
  readonly preview: Array<{ id: string }>;
}

interface CollectionViewBody extends CollectionBody {
  readonly items: Array<{ id: string }>;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let buyer: Agent;
let otherBuyer: Agent;
let categoryId = '';
let shopId = '';
let productAId = '';
let productBId = '';
const accountIds: string[] = [];
const productIds: string[] = [];

describe('Этап 3 «Кабинеты v1»: персональные подборки', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E подборки', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    const brand = request.agent(server);
    buyer = request.agent(server);
    otherBuyer = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    const otherSession = await registerUser(otherBuyer, otherEmail);
    accountIds.push(brandSession.userId, buyerSession.userId, otherSession.userId);

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская подборок', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    for (const [index, title] of ['Ваза', 'Свеча'].entries()) {
      const created = await brand
        .post('/api/seller/products')
        .send({
          categoryId,
          slug: `e2e-collections-product-${index}${suffix}`,
          title,
          description: 'Товар для e2e персональных подборок.',
          materials: ['керамика'],
          tags: [],
          imageUrls: [`https://example.com/${index}${suffix}.webp`],
          variants: [{ title: 'Основной', priceMinor: 120_000, stockQty: 5 }],
        })
        .expect(201);
      productIds.push(created.body.id);
      await brand.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
    }
    productAId = productIds[0] ?? '';
    productBId = productIds[1] ?? '';
  });

  afterAll(async () => {
    await prisma.userCollection.deleteMany({ where: { userId: { in: accountIds } } });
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

  it('подборки требуют входа', async () => {
    await request(server).get('/api/me/collections').expect(401);
    await request(server)
      .post('/api/me/collections')
      .send({ title: 'Идеи для подарков' })
      .expect(401);
    await request(server)
      .get('/api/me/collections/00000000-0000-7000-8000-000000000000')
      .expect(401);
  });

  it('создаёт подборку, правит название и описание, отдаёт пустое превью', async () => {
    const created = await buyer
      .post('/api/me/collections')
      .send({ title: 'Идеи для подарков', description: 'На день рождения' })
      .expect(201);
    expect(created.body).toMatchObject({
      title: 'Идеи для подарков',
      description: 'На день рождения',
      itemCount: 0,
      preview: [],
    });

    const patched = await buyer
      .patch(`/api/me/collections/${created.body.id}`)
      .send({ description: '' })
      .expect(200);
    expect(patched.body.description).toBeNull();

    const emptyPatch = await buyer
      .patch(`/api/me/collections/${created.body.id}`)
      .send({})
      .expect(422);
    expect(emptyPatch.body.code).toBe('VALIDATION_ERROR');

    await buyer.get(`/api/me/collections/${created.body.id}`).expect(200);
  });

  it('состав: полная замена, одиночные PUT/DELETE идемпотентны', async () => {
    const created = await buyer.post('/api/me/collections').send({ title: 'Моя мастерская' });
    const id = (created.body as CollectionBody).id;

    await buyer.put(`/api/me/collections/${id}/items/${productAId}`).expect(204);
    await buyer.put(`/api/me/collections/${id}/items/${productAId}`).expect(204);

    let view = await buyer.get(`/api/me/collections/${id}`).expect(200);
    expect((view.body as CollectionViewBody).items.map((item) => item.id)).toEqual([productAId]);

    await buyer.put(`/api/me/collections/${id}/items/${productBId}`).expect(204);
    view = await buyer.get(`/api/me/collections/${id}`).expect(200);
    expect((view.body as CollectionViewBody).items.map((item) => item.id)).toEqual([
      productAId,
      productBId,
    ]);

    // Полная замена: порядок массива и схлопывание дублей.
    const replaced = await buyer
      .put(`/api/me/collections/${id}/items`)
      .send({ productIds: [productBId, productAId, productBId] })
      .expect(200);
    expect((replaced.body as CollectionViewBody).items.map((item) => item.id)).toEqual([
      productBId,
      productAId,
    ]);

    await buyer.delete(`/api/me/collections/${id}/items/${productAId}`).expect(204);
    await buyer.delete(`/api/me/collections/${id}/items/${productAId}`).expect(204);
    view = await buyer.get(`/api/me/collections/${id}`).expect(200);
    expect((view.body as CollectionViewBody).items.map((item) => item.id)).toEqual([productBId]);
  });

  it('скрытый или несуществующий товар добавить нельзя — 422 COLLECTION_PRODUCT_UNAVAILABLE', async () => {
    const created = await buyer.post('/api/me/collections').send({ title: 'Скрытые' });
    const id = (created.body as CollectionBody).id;
    const missingProductId = '00000000-0000-7000-8000-000000000000';

    const single = await buyer
      .put(`/api/me/collections/${id}/items/${missingProductId}`)
      .expect(422);
    expect(single.body.code).toBe('COLLECTION_PRODUCT_UNAVAILABLE');

    const replace = await buyer
      .put(`/api/me/collections/${id}/items`)
      .send({ productIds: [productAId, missingProductId] })
      .expect(422);
    expect(replace.body.code).toBe('COLLECTION_PRODUCT_UNAVAILABLE');
    expect(replace.body.details).toMatchObject({ productIds: [missingProductId] });
  });

  it('чужая подборка неотличима от несуществующей — 404 USER_COLLECTION_NOT_FOUND', async () => {
    const created = await buyer.post('/api/me/collections').send({ title: 'Личное' });
    const id = (created.body as CollectionBody).id;

    await otherBuyer.get(`/api/me/collections/${id}`).expect(404);
    const patch = await otherBuyer
      .patch(`/api/me/collections/${id}`)
      .send({ title: 'Захват' })
      .expect(404);
    expect(patch.body.code).toBe('USER_COLLECTION_NOT_FOUND');
    await otherBuyer.delete(`/api/me/collections/${id}`).expect(404);
    await otherBuyer.put(`/api/me/collections/${id}/items/${productAId}`).expect(404);

    expect((await otherBuyer.get('/api/me/collections').expect(200)).body).toEqual([]);
  });

  it('удаление подборки убирает состав и отвечает 204', async () => {
    const created = await buyer.post('/api/me/collections').send({ title: 'Временная' });
    const id = (created.body as CollectionBody).id;
    await buyer.put(`/api/me/collections/${id}/items/${productAId}`).expect(204);

    await buyer.delete(`/api/me/collections/${id}`).expect(204);
    await buyer.get(`/api/me/collections/${id}`).expect(404);
    await buyer.delete(`/api/me/collections/${id}`).expect(404);

    const left = await prisma.userCollectionItem.count({ where: { collectionId: id } });
    expect(left).toBe(0);
  });

  it('31-я коллекция — 409 USER_COLLECTION_LIMIT', async () => {
    const current = await otherBuyer.get('/api/me/collections').expect(200);
    const total = (current.body as CollectionBody[]).length;

    for (let index = total; index < 30; index += 1) {
      await otherBuyer
        .post('/api/me/collections')
        .send({ title: `Коллекция ${index + 1}` })
        .expect(201);
    }

    const over = await otherBuyer
      .post('/api/me/collections')
      .send({ title: 'Лишняя' })
      .expect(409);
    expect(over.body.code).toBe('USER_COLLECTION_LIMIT');
    expect(over.body.details).toMatchObject({ limit: 30 });
  });

  it('полная коллекция не принимает новый товар — 409 USER_COLLECTION_ITEMS_LIMIT', async () => {
    const list = await otherBuyer.get('/api/me/collections').expect(200);
    const target = (list.body as CollectionBody[])[0];
    expect(target).toBeDefined();

    // Состав наполняется напрямую: 100 реальных видимых товаров в e2e не нужны.
    await prisma.userCollectionItem.createMany({
      data: Array.from({ length: 100 }, (_, index) => ({
        collectionId: target?.id ?? '',
        productId: `bulk-${index}`,
        position: index,
      })),
    });

    const over = await otherBuyer
      .put(`/api/me/collections/${target?.id}/items/${productAId}`)
      .expect(409);
    expect(over.body.code).toBe('USER_COLLECTION_ITEMS_LIMIT');
    expect(over.body.details).toMatchObject({ limit: 100 });
  });
});


