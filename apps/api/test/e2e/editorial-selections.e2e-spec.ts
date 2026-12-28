import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { SelectionService } from '../../src/modules/editorial/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-sel-cat${suffix}`;
const shopSlug = `e2e-sel-shop${suffix}`;
const brandEmail = `e2e-sel-brand${suffix}@example.com`;
const editorEmail = `e2e-sel-editor${suffix}@example.com`;
const moderatorEmail = `e2e-sel-moderator${suffix}@example.com`;
const collectionSlug = `e2e-sel${suffix}`;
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

describe('Этап 4.5: метки редакции, новинки, новые бренды, директория', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E метки', path: `/${categorySlug}/`, depth: 0 },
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
      .send({ name: 'Мастерская меток', slug: shopSlug, city: 'Тверь', pickupAvailable: true })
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
          description: 'Товар для проверки меток редакции.',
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
        title: 'Лимит',
        description: 'Лимитированные серии',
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

  it('редактор ставит метку «Выбор редакции», модератор получает 403', async () => {
    const forbidden = await moderator
      .post('/api/admin/selections')
      .send({ targetType: 'PRODUCT', targetId: productIds[0] })
      .expect(403);
    expect(forbidden.body.code).toBe('ROLE_REQUIRED');

    const created = await editor
      .post('/api/admin/selections')
      .send({ targetType: 'PRODUCT', targetId: productIds[0], collectionId })
      .expect(201);
    expect(created.body).toMatchObject({
      targetType: 'PRODUCT',
      targetId: productIds[0],
      targetTitle: productTitles[0],
      status: 'ACTIVE',
      collection: { id: collectionId, slug: collectionSlug, title: 'Лимит' },
    });
    expect(new Date(created.body.expiresAt).getTime()).toBeGreaterThan(Date.now());

    const duplicate = await editor
      .post('/api/admin/selections')
      .send({ targetType: 'PRODUCT', targetId: productIds[0] })
      .expect(409);
    expect(duplicate.body.code).toBe('SELECTION_ALREADY_ACTIVE');

    const list = await editor.get('/api/admin/selections').expect(200);
    expect(list.body.map((item: { targetId: string }) => item.targetId)).toContain(productIds[0]);
  });

  it('метка видна на PDP и в плитке листинга, ведёт на подборку', async () => {
    const label = await request(server)
      .get(`/api/collections/product/${productIds[0]}`)
      .expect(200);
    expect(label.body.collection).toEqual({ slug: collectionSlug, title: 'Лимит' });
    expect(label.body.selection).toMatchObject({
      collection: { slug: collectionSlug, title: 'Лимит' },
    });

    const listing = await request(server)
      .get(`/api/listings?brand=${shopSlug}&limit=24`)
      .expect(200);
    const marked = (listing.body.items as Array<Record<string, unknown>>).find(
      (item) => item.id === productIds[0],
    );
    expect(marked?.editorialLabel).toMatchObject({
      collectionSlug,
      collectionTitle: 'Лимит',
    });
    const plain = (listing.body.items as Array<Record<string, unknown>>).find(
      (item) => item.id === productIds[1],
    );
    expect(plain?.editorialLabel).toBeNull();
  });

  it('срок метки истёк — воркер снимает метку и пишет куратору (D-17)', async () => {
    const selection = await prisma.editorialSelection.findFirstOrThrow({
      where: { targetType: 'PRODUCT', targetId: productIds[0], status: 'ACTIVE' },
    });
    await prisma.editorialSelection.update({
      where: { id: selection.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    // До тика воркера метка уже не показывается: срок проверяется на чтении.
    const before = await request(server)
      .get(`/api/collections/product/${productIds[0]}`)
      .expect(200);
    expect(before.body.selection).toBeNull();

    const result = await app.get(SelectionService).runMaintenance(new Date());
    expect(result.expiredSelections).toBeGreaterThanOrEqual(1);

    const expired = await prisma.editorialSelection.findUniqueOrThrow({
      where: { id: selection.id },
    });
    expect(expired.status).toBe('EXPIRED');

    const outbox = await prisma.notificationOutbox.findFirst({
      where: { idempotencyKey: `editorial.selection_expired:${selection.id}` },
    });
    expect(outbox?.templateCode).toBe('editorial.selection_expired');
    expect(outbox?.recipientEmail).toBe(editorEmail);
  });

  it('скрытый товар метку не получает, а метку на скрытый товар не поставить', async () => {
    const hiddenId = productIds[1] ?? '';
    await moderator
      .post(`/api/admin/products/${hiddenId}/hide`)
      .send({
        internalReason: 'фото не соответствуют товару',
        publicMessage: 'Фото не соответствуют товару',
      })
      .expect(201);

    const unavailable = await editor
      .post('/api/admin/selections')
      .send({ targetType: 'PRODUCT', targetId: hiddenId })
      .expect(422);
    expect(unavailable.body.code).toBe('SELECTION_TARGET_UNAVAILABLE');

    const label = await request(server)
      .get(`/api/collections/product/${hiddenId}`)
      .expect(200);
    expect(label.body).toEqual({ collection: null, selection: null });
  });

  it('недоступный товар автоматически убирается из подборки (CAT-16)', async () => {
    const hiddenId = productIds[1] ?? '';
    const result = await app.get(SelectionService).runMaintenance(new Date());
    expect(result.hiddenItems).toBeGreaterThanOrEqual(1);

    const page = await request(server).get(`/api/collections/${collectionSlug}`).expect(200);
    expect((page.body.items as Array<{ id: string }>).map((item) => item.id)).toEqual([
      productIds[0],
      productIds[2],
    ]);
    expect(page.body.curatorName).toBe('Анна, редактор');

    const outbox = await prisma.notificationOutbox.findFirst({
      where: {
        idempotencyKey: `editorial.collection_item_hidden:${collectionId}:${hiddenId}`,
      },
    });
    expect(outbox?.templateCode).toBe('editorial.collection_item_hidden');
  });

  it('снятие метки редактором оставляет запись со статусом REVOKED', async () => {
    const created = await editor
      .post('/api/admin/selections')
      .send({ targetType: 'PRODUCT', targetId: productIds[2] })
      .expect(201);

    const revoked = await editor.delete(`/api/admin/selections/${created.body.id}`).expect(200);
    expect(revoked.body.status).toBe('REVOKED');
    expect(revoked.body.revokedAt).not.toBeNull();

    const again = await editor.delete(`/api/admin/selections/${created.body.id}`).expect(412);
    expect(again.body.code).toBe('INVALID_STATUS_TRANSITION');

    const label = await request(server)
      .get(`/api/collections/product/${productIds[2]}`)
      .expect(200);
    expect(label.body.selection).toBeNull();
  });

  it('новинки: только товары за 30 дней (PUB-13, CAT-13)', async () => {
    const oldId = productIds[2] ?? '';
    await prisma.product.update({
      where: { id: oldId },
      data: { publishedAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000) },
    });

    const fresh = await request(server).get(`/api/new?brand=${shopSlug}`).expect(200);
    const freshIds = (fresh.body.items as Array<{ id: string }>).map((item) => item.id);
    expect(freshIds).toContain(productIds[0]);
    expect(freshIds).not.toContain(oldId);
    expect(fresh.body.total).toBeGreaterThanOrEqual(1);

    const all = await request(server).get(`/api/listings?brand=${shopSlug}`).expect(200);
    expect((all.body.items as Array<{ id: string }>).map((item) => item.id)).toContain(oldId);
  });

  it('новые бренды: допущенные за 90 дней (PUB-14, CAT-14)', async () => {
    const response = await request(server).get('/api/new-brands').expect(200);
    const slugs = (response.body.items as Array<{ shop: { slug: string } }>).map(
      (item) => item.shop.slug,
    );
    expect(slugs).toContain(shopSlug);

    const item = (response.body.items as Array<Record<string, unknown>>).find(
      (entry) => (entry.shop as { slug: string }).slug === shopSlug,
    );
    expect(item?.isNew).toBe(true);
    expect(Array.isArray(item?.showcase)).toBe(true);
  });

  it('директория брендов: A–Z, фильтры по городу и категории (PUB-07, CAT-15)', async () => {
    const all = await request(server).get('/api/brands').expect(200);
    const names = (all.body.items as Array<{ shop: { name: string } }>).map(
      (item) => item.shop.name,
    );
    expect(names).toContain('Мастерская меток');
    expect([...names].sort((left, right) => left.localeCompare(right))).toEqual(names);

    const byCity = await request(server)
      .get(`/api/brands?city=${encodeURIComponent('тверь')}`)
      .expect(200);
    expect(
      (byCity.body.items as Array<{ shop: { slug: string } }>).map((item) => item.shop.slug),
    ).toContain(shopSlug);

    const byCategory = await request(server)
      .get(`/api/brands?category=${categorySlug}`)
      .expect(200);
    expect(
      (byCategory.body.items as Array<{ shop: { slug: string } }>).map((item) => item.shop.slug),
    ).toContain(shopSlug);

    const other = await request(server).get('/api/brands?category=net-takoy-kategorii').expect(200);
    expect(other.body.total).toBe(0);
    expect(other.body.facets.categories.length).toBeGreaterThan(0);
  });
});
