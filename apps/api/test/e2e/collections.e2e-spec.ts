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
const categorySlug = `e2e-selects-cat${suffix}`;
const shopSlug = `e2e-selects-shop${suffix}`;
const brandEmail = `e2e-selects-brand${suffix}@example.com`;
const editorEmail = `e2e-selects-editor${suffix}@example.com`;
const moderatorEmail = `e2e-selects-moderator${suffix}@example.com`;
const collectionSlug = `e2e-selects${suffix}`;
const productSlugs = [`svecha${suffix}`, `pano${suffix}`, `vaza${suffix}`];
const productTitles = ['Свеча восковая', 'Панно керамическое', 'Ваза глиняная'];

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

function itemIds(body: { items: Array<{ id: string }> }): string[] {
  return body.items.map((item) => item.id);
}

describe('Этап 7: редакционные подборки', () => {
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

    brand = request.agent(server);
    editor = request.agent(server);
    moderator = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const editorSession = await registerUser(editor, editorEmail);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    accountIds.push(brandSession.userId, editorSession.userId, moderatorSession.userId);

    // Роли читаются из БД: cookie перевыпускать не нужно.
    await prisma.accountRole.createMany({
      data: [
        { accountId: editorSession.userId, role: 'EDITOR' },
        { accountId: moderatorSession.userId, role: 'MODERATOR' },
      ],
    });

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская подборок', slug: shopSlug, city: 'Тверь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    for (const [index, productSlug] of productSlugs.entries()) {
      const created = await brand
        .post('/api/seller/products')
        .send({
          categoryId,
          slug: productSlug,
          title: productTitles[index] ?? 'Товар',
          description: 'Товар для проверки редакционных подборок.',
          materials: ['глина'],
          tags: ['лимит'],
          imageUrls: [`https://example.com/${productSlug}.webp`],
          variants: [{ title: 'Основной', priceMinor: 100_000 + index * 10_000, stockQty: 5 }],
        })
        .expect(201);
      productIds.push(created.body.id);
      await brand.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
    }
  });

  afterAll(async () => {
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

  it('редактор создаёт черновик, публика его не видит, модератор получает 403', async () => {
    const forbidden = await moderator
      .post('/api/admin/collections')
      .send({ slug: collectionSlug, title: 'Лимит', description: 'Лимитированные серии' })
      .expect(403);
    expect(forbidden.body.code).toBe('ROLE_REQUIRED');

    const created = await editor
      .post('/api/admin/collections')
      .send({
        slug: collectionSlug,
        title: 'Лимит',
        description: 'Лимитированные серии ручной работы',
        isSponsored: true,
      })
      .expect(201);
    collectionId = created.body.id;
    expect(created.body).toMatchObject({
      slug: collectionSlug,
      status: 'DRAFT',
      isSponsored: true,
      itemIds: [],
      publishedAt: null,
    });

    const duplicate = await editor
      .post('/api/admin/collections')
      .send({ slug: collectionSlug, title: 'Лимит', description: '' })
      .expect(409);
    expect(duplicate.body.code).toBe('COLLECTION_SLUG_TAKEN');

    const list = await request(server).get('/api/collections').expect(200);
    expect(list.body.map((item: { slug: string }) => item.slug)).not.toContain(collectionSlug);

    const draft = await request(server).get(`/api/collections/${collectionSlug}`).expect(404);
    expect(draft.body.code).toBe('COLLECTION_NOT_FOUND');
  });

  it('подборка без slug получает адрес из названия', async () => {
    const created = await editor
      .post('/api/admin/collections')
      .send({ title: `Лимит ${runId}`, description: '' })
      .expect(201);

    expect(created.body.slug).toBe(`limit-${runId}`);
  });

  it('состав сохраняется в заданном порядке, публикация открывает подборку', async () => {
    const order = [productIds[2], productIds[0], productIds[1]];
    const updated = await editor
      .put(`/api/admin/collections/${collectionId}/items`)
      .send({ productIds: order })
      .expect(200);
    expect(updated.body.itemIds).toEqual(order);

    const published = await editor
      .post(`/api/admin/collections/${collectionId}/publish`)
      .expect(201);
    expect(published.body.status).toBe('PUBLISHED');
    expect(published.body.publishedAt).not.toBeNull();

    const list = await request(server).get('/api/collections').expect(200);
    expect(list.body).toEqual([
      {
        slug: collectionSlug,
        title: 'Лимит',
        description: 'Лимитированные серии ручной работы',
        isSponsored: true,
        position: 0,
        publishedAt: expect.any(String),
        curatorName: null,
        coverUrl: `https://example.com/${productSlugs[2]}.webp`,
        itemCount: 3,
      },
    ]);

    const page = await request(server).get(`/api/collections/${collectionSlug}`).expect(200);
    expect(itemIds(page.body)).toEqual(order);
    expect(page.body.items[0]).toMatchObject({
      id: productIds[2],
      shopSlug,
      shopName: 'Мастерская подборок',
      category: { slug: categorySlug, name: 'E2E подборки' },
    });
  });

  it('метка редакции на PDP: товар из опубликованной подборки получает ссылку (этап 4.3)', async () => {
    const label = await request(server)
      .get(`/api/collections/product/${productIds[0]}`)
      .expect(200);
    expect(label.body).toEqual({
      collection: { slug: collectionSlug, title: 'Лимит' },
      selection: null,
    });

    const none = await request(server)
      .get('/api/collections/product/00000000-0000-4000-8000-000000000000')
      .expect(200);
    expect(none.body).toEqual({ collection: null, selection: null });
  });

  it('скрытый модератором товар выпадает из подборки, новый скрытый добавить нельзя', async () => {
    const hiddenId = productIds[1] ?? '';
    const hidden = await moderator
      .post(`/api/admin/products/${hiddenId}/hide`)
      .send({
        internalReason: 'фото не соответствуют товару',
        publicMessage: 'Фото не соответствуют товару',
      })
      .expect(201);
    expect(hidden.body.product.moderationHiddenAt).not.toBeNull();

    const page = await request(server).get(`/api/collections/${collectionSlug}`).expect(200);
    expect(itemIds(page.body)).toEqual([productIds[2], productIds[0]]);

    // Админка по-прежнему помнит товар в составе, но превью его не отдаёт.
    const adminList = await editor.get('/api/admin/collections').expect(200);
    const adminCollection = (adminList.body as Array<Record<string, unknown>>).find(
      (item) => item.id === collectionId,
    );
    expect(adminCollection?.itemIds).toEqual([productIds[2], productIds[0], hiddenId]);
    expect(itemIds(adminCollection as unknown as { items: Array<{ id: string }> })).toEqual([
      productIds[2],
      productIds[0],
    ]);

    // В другую подборку скрытый товар добавить нельзя.
    const second = await editor
      .post('/api/admin/collections')
      .send({ slug: `${collectionSlug}-second`, title: 'Вторая', description: '' })
      .expect(201);
    const unavailable = await editor
      .put(`/api/admin/collections/${second.body.id}/items`)
      .send({ productIds: [hiddenId] })
      .expect(422);
    expect(unavailable.body.code).toBe('COLLECTION_PRODUCT_UNAVAILABLE');
  });

  it('валидация: лимит 24, повторная публикация, PATCH и неизвестная подборка', async () => {
    const ids = Array.from(
      { length: 25 },
      (_, index) => `00000000-0000-7000-8000-${String(index).padStart(12, '0')}`,
    );
    const tooMany = await editor
      .put(`/api/admin/collections/${collectionId}/items`)
      .send({ productIds: ids })
      .expect(422);
    expect(tooMany.body.code).toBe('VALIDATION_ERROR');

    const again = await editor
      .post(`/api/admin/collections/${collectionId}/publish`)
      .expect(412);
    expect(again.body.code).toBe('INVALID_STATUS_TRANSITION');

    const patched = await editor
      .patch(`/api/admin/collections/${collectionId}`)
      .send({ title: 'Лимит: новое имя', position: 5 })
      .expect(200);
    expect(patched.body).toMatchObject({ title: 'Лимит: новое имя', position: 5 });

    const missing = await editor
      .post('/api/admin/collections/00000000-0000-7000-8000-000000000000/publish')
      .expect(404);
    expect(missing.body.code).toBe('COLLECTION_NOT_FOUND');
  });

  it('снятие с публикации скрывает подборку и очищает дату', async () => {
    const unpublished = await editor
      .post(`/api/admin/collections/${collectionId}/unpublish`)
      .expect(201);
    expect(unpublished.body.status).toBe('DRAFT');
    expect(unpublished.body.publishedAt).toBeNull();

    const page = await request(server).get(`/api/collections/${collectionSlug}`).expect(404);
    expect(page.body.code).toBe('COLLECTION_NOT_FOUND');
    const list = await request(server).get('/api/collections').expect(200);
    expect(list.body).toEqual([]);
  });
});