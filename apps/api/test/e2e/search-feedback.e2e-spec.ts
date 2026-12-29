import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-quality-cat${suffix}`;
const shopSlug = `e2e-quality-shop${suffix}`;
const buyerEmail = `e2e-quality-buyer${suffix}@example.com`;
const editorEmail = `e2e-quality-editor${suffix}@example.com`;
const moderatorEmail = `e2e-quality-moderator${suffix}@example.com`;
const synonymTerm = `e2esyn${runId}`;
const goldenQuery = `плед${runId}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let buyer: Agent;
let editor: Agent;
let moderator: Agent;
let categoryId = '';
let shopId = '';
let productId = '';
let startedAt = new Date();
const accountIds: string[] = [];

describe('Этап 5.3: обратная связь, консоль качества, fair exposure', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
    startedAt = new Date();

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E качество', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;
    await prisma.searchCategory.upsert({
      where: { slug: categorySlug },
      create: { slug: categorySlug, path: `/${categorySlug}/`, name: 'E2E качество' },
      update: {},
    });

    const shop = await prisma.shop.create({
      data: {
        ownerUserId: `owner-quality${suffix}`,
        slug: shopSlug,
        name: 'Мастерская качества',
        status: 'ACTIVE',
        approvedAt: new Date(),
      },
    });
    shopId = shop.id;

    const product = await prisma.product.create({
      data: {
        shopId,
        categoryId,
        slug: `pled-quality${suffix}`,
        title: 'Плед крупной вязки',
        description: 'Тёплый плед из шерсти',
        materials: ['шерсть'],
        tags: [],
        imageUrls: ['https://media.test/pled.webp'],
        status: 'PUBLISHED',
        publishedAt: new Date(),
        priceFromMinor: 450_000,
      },
    });
    productId = product.id;

    await prisma.productSearchDoc.create({
      data: {
        productId,
        shopId,
        categoryPath: `/${categorySlug}/`,
        title: 'Плед крупной вязки',
        slug: `pled-quality${suffix}`,
        imageCardUrls: ['https://media.test/pled-card.webp'],
        imageThumbUrls: ['https://media.test/pled-thumb.webp'],
        document: 'Плед крупной вязки. Тёплый плед из шерсти. Материалы: шерсть.',
        priceFromMinor: 450_000,
        inStock: true,
        isPublished: true,
        isHidden: false,
        sourceHash: 'e2e-quality',
        publishedAt: new Date(),
      },
    });

    buyer = request.agent(server);
    editor = request.agent(server);
    moderator = request.agent(server);
    const buyerSession = await registerUser(buyer, buyerEmail);
    const editorSession = await registerUser(editor, editorEmail);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    accountIds.push(buyerSession.userId, editorSession.userId, moderatorSession.userId);
    await prisma.accountRole.createMany({
      data: [
        { accountId: editorSession.userId, role: 'EDITOR' },
        { accountId: moderatorSession.userId, role: 'MODERATOR' },
      ],
    });
  });

  afterAll(async () => {
    await prisma.searchFeedback.deleteMany({ where: { createdAt: { gte: startedAt } } });
    await prisma.searchQuery.deleteMany({ where: { createdAt: { gte: startedAt } } });
    await prisma.searchQualitySnapshot.deleteMany({ where: { createdAt: { gte: startedAt } } });
    await prisma.searchGoldenQuery.deleteMany({ where: { query: goldenQuery } });
    await prisma.searchSynonym.deleteMany({ where: { term: synonymTerm } });
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.searchCategory.deleteMany({ where: { slug: categorySlug } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('поиск отдаёт queryId и пишет итог выдачи для метрик', async () => {
    const response = await buyer.get(`/api/search?q=${encodeURIComponent('плед')}`).expect(200);

    expect(response.body.queryId).toEqual(expect.any(String));
    expect(response.body.items.map((item: { id: string }) => item.id)).toContain(productId);

    const saved = await prisma.searchQuery.findUniqueOrThrow({
      where: { id: response.body.queryId as string },
    });
    expect(saved.userId).toBe(accountIds[0]);
    expect(saved.resultCount).toBeGreaterThanOrEqual(1);
    expect(saved.shownShopIds).toContain(shopId);
  });

  it('обратная связь: гость и вошедший, «полезно / не то» + причина', async () => {
    const search = await buyer.get(`/api/search?q=${encodeURIComponent('плед')}`).expect(200);

    const useful = await buyer
      .post('/api/search/feedback')
      .send({ queryId: search.body.queryId, query: 'плед', verdict: 'USEFUL' })
      .expect(201);
    expect(useful.body.id).toEqual(expect.any(String));

    const notRelevant = await request(server)
      .post('/api/search/feedback')
      .send({ query: 'плед', verdict: 'NOT_RELEVANT', reason: 'не тот цвет' })
      .expect(201);

    const rows = await prisma.searchFeedback.findMany({
      where: { id: { in: [useful.body.id as string, notRelevant.body.id as string] } },
    });
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.verdict === 'USEFUL')?.userId).toBe(accountIds[0]);
    expect(rows.find((row) => row.verdict === 'NOT_RELEVANT')?.userId).toBeNull();
    expect(rows.find((row) => row.verdict === 'NOT_RELEVANT')?.reason).toBe('не тот цвет');
  });

  it('обратная связь: пустой запрос и неизвестная оценка — 422', async () => {
    const empty = await request(server)
      .post('/api/search/feedback')
      .send({ query: '  ', verdict: 'USEFUL' })
      .expect(422);
    expect(empty.body.code).toBe('VALIDATION_ERROR');

    const badVerdict = await request(server)
      .post('/api/search/feedback')
      .send({ query: 'плед', verdict: 'MAYBE' })
      .expect(422);
    expect(badVerdict.body.code).toBe('VALIDATION_ERROR');
  });

  it('консоль качества: покупателю и модератору 403, редактору — метрики', async () => {
    const buyerDenied = await buyer.get('/api/admin/search-quality').expect(403);
    expect(buyerDenied.body.code).toBe('ROLE_REQUIRED');

    const moderatorDenied = await moderator.get('/api/admin/search-quality').expect(403);
    expect(moderatorDenied.body.code).toBe('ROLE_REQUIRED');

    const view = await editor.get('/api/admin/search-quality?days=30').expect(200);
    expect(view.body.period.days).toBe(30);
    expect(view.body.metrics.queries).toBeGreaterThanOrEqual(1);
    expect(view.body.metrics.feedbackTotal).toBeGreaterThanOrEqual(2);
    expect(view.body.metrics.feedbackNotRelevant).toBeGreaterThanOrEqual(1);
    expect(view.body.metrics.notRelevantRate).toBeGreaterThan(0);
    expect(view.body.metrics.brands.map((brand: { shopId: string }) => brand.shopId)).toContain(
      shopId,
    );
    expect(
      view.body.metrics.topQueries.map((entry: { query: string }) => entry.query),
    ).toContain('плед');
    expect(view.body.metrics.topReasons.map((entry: { reason: string }) => entry.reason)).toContain(
      'не тот цвет',
    );
    expect(view.body.goldenSet.threshold).toBeGreaterThan(0);
  });

  it('словарь синонимов: правка нормализует термин, пустой — 422', async () => {
    const updated = await editor
      .put('/api/admin/search-quality/synonyms')
      .send({ items: [{ term: `  ${synonymTerm.toUpperCase()} `, canonical: 'Плед' }] })
      .expect(200);
    const entry = (updated.body as { term: string; canonical: string }[]).find(
      (item) => item.term === synonymTerm,
    );
    expect(entry).toMatchObject({ term: synonymTerm, canonical: 'плед', isActive: true });

    const invalid = await editor
      .put('/api/admin/search-quality/synonyms')
      .send({ items: [{ term: '   ', canonical: 'плед' }] })
      .expect(422);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
  });

  it('golden set и срез качества: NDCG@10 считается по разметке', async () => {
    const golden = await editor
      .put('/api/admin/search-quality/golden')
      .send({ items: [{ query: goldenQuery, expectedIds: [productId] }] })
      .expect(200);
    expect(
      (golden.body as { query: string; expectedIds: string[] }[]).find(
        (entry) => entry.query === goldenQuery,
      )?.expectedIds,
    ).toEqual([productId]);

    const snapshot = await editor.post('/api/admin/search-quality/snapshots?days=30').expect(201);
    expect(snapshot.body.ndcg).toEqual(expect.any(Number));
    expect(snapshot.body.queries).toBeGreaterThanOrEqual(1);

    const view = await editor.get('/api/admin/search-quality').expect(200);
    expect(view.body.snapshot.id).toBe(snapshot.body.id);
    expect(view.body.goldenSet.total).toBeGreaterThanOrEqual(1);
    expect(view.body.goldenSet.lastNdcg).toBe(snapshot.body.ndcg);
  });
});
