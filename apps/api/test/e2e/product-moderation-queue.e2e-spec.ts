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
const rootSlug = `e2e-modq-root-${runId}`;
const riskSlug = `e2e-modq-risk-${runId}`;
const shopSlug = `e2e-modq-shop-${runId}`;
const brandEmail = `e2e-modq-brand-${runId}@example.com`;
const moderatorEmail = `e2e-modq-mod-${runId}@example.com`;

const LONG_DESCRIPTION =
  'Плед ручной работы из мериносовой шерсти: крупная вязка, мягкая фактура, бережная упаковка и доставка по России.';

const PHOTOS = [
  `https://example.com/modq-${runId}-1.jpg`,
  `https://example.com/modq-${runId}-2.jpg`,
  `https://example.com/modq-${runId}-3.jpg`,
];

type Agent = ReturnType<typeof request.agent>;

interface ReviewBody {
  readonly reviewState: string;
  readonly qualityScore: number;
  readonly issues: readonly { readonly code: string }[];
}

interface SellerProductBody {
  readonly id: string;
  readonly slug: string;
  readonly status: string;
  readonly reviewState: string;
  readonly reviewDeadlineAt: string | null;
  readonly moderationHiddenAt: string | null;
}

interface EventBody {
  readonly action: string;
  readonly decisionCode: string | null;
  readonly fieldReasons: Record<string, string[]>;
  readonly scope: string;
  readonly policyVersion: string | null;
}

interface ProductReviewBody {
  readonly product: SellerProductBody;
  readonly events: readonly EventBody[];
}

interface QueueItemBody {
  readonly product: SellerProductBody;
  readonly shop: { readonly id: string; readonly name: string };
  readonly risk: string;
}

interface ErrorBody {
  readonly code: string;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let moderator: Agent;
let shopId = '';
let rootId = '';
let riskId = '';
let brandUserId = '';
const accountIds: string[] = [];

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    categoryId: rootId,
    title: `Товар очереди ${runId}`,
    description: LONG_DESCRIPTION,
    materials: ['шерсть'],
    tags: [],
    imageUrls: PHOTOS,
    variants: [{ title: 'Основной', priceMinor: 300_000, stockQty: 2 }],
    ...overrides,
  };
}

async function createProduct(overrides: Record<string, unknown> = {}): Promise<SellerProductBody> {
  const response = await brand.post('/api/seller/products').send(payload(overrides)).expect(201);
  return response.body as SellerProductBody;
}

async function submit(productId: string): Promise<ReviewBody> {
  const response = await brand.post(`/api/seller/products/${productId}/submit`).expect(201);
  return response.body as ReviewBody;
}

describe('Этап 2.3 программы: очередь ручной модерации и причины по полям', () => {
  beforeAll(async () => {
    // Риск-категория теста (эвристика AI-A02) подменяет список слагов из конфига.
    process.env.MODERATION_RISK_CATEGORY_SLUGS = riskSlug;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E очередь', path: `/${rootSlug}/`, depth: 0 },
    });
    rootId = root.id;
    const risky = await prisma.category.create({
      data: {
        slug: riskSlug,
        name: 'E2E риск-категория',
        parentId: root.id,
        path: `/${rootSlug}/${riskSlug}/`,
        depth: 1,
      },
    });
    riskId = risky.id;

    brand = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    accountIds.push(brandSession.userId);
    brandUserId = brandSession.userId;
    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская очереди', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);

    moderator = request.agent(server);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    accountIds.push(moderatorSession.userId);
    await prisma.accountRole.create({ data: { accountId: moderatorSession.userId, role: 'MODERATOR' } });
  });

  afterAll(async () => {
    const products = await prisma.product.findMany({ where: { shopId }, select: { id: true } });
    const productIds = products.map((product) => product.id);
    if (productIds.length > 0) {
      await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productModerationEvent.deleteMany({
        where: { productId: { in: productIds } },
      });
      await prisma.productAttribute.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productImage.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    }
    await prisma.notificationOutbox.deleteMany({
      where: { recipientUserId: { in: [...accountIds, brandUserId] } },
    });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.searchCategory.deleteMany({ where: { slug: { in: [rootSlug, riskSlug] } } });
    await prisma.category.deleteMany({ where: { id: { in: [riskId, rootId] } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    delete process.env.MODERATION_RISK_CATEGORY_SLUGS;
    await app?.close();
  });

  it('первый товар нового бренда уходит в очередь, публикация ждёт решения', async () => {
    const created = await createProduct({ title: `Первый товар бренда ${runId}` });

    const reviewResult = await submit(created.id);
    expect(reviewResult.reviewState).toBe('PENDING');
    expect(reviewResult.qualityScore).toBe(100);

    const blocked = await brand.post(`/api/seller/products/${created.id}/publish`).expect(412);
    expect((blocked.body as ErrorBody).code).toBe('MODERATION_REQUIRED');

    const queue = await moderator
      .get('/api/admin/moderation/products')
      .query({ shopId })
      .expect(200);
    const item = (queue.body as QueueItemBody[]).find((entry) => entry.product.id === created.id);
    expect(item).toMatchObject({
      risk: 'NEW_SHOP',
      product: { reviewState: 'PENDING' },
      shop: { id: shopId },
    });
    expect(item?.product.reviewDeadlineAt).not.toBeNull();
  });

  it('take, причины из словаря и возврат на исправление с письмом бренду', async () => {
    const queue = await moderator.get('/api/admin/moderation/products').query({ shopId }).expect(200);
    const pending = (queue.body as QueueItemBody[]).find((item) =>
      item.product.title.startsWith('Первый товар'),
    );
    const productId = pending?.product.id ?? '';
    expect(productId).not.toBe('');

    const taken = await moderator
      .post(`/api/admin/moderation/products/${productId}/take`)
      .send({})
      .expect(201);
    expect((taken.body as ProductReviewBody).product.reviewState).toBe('IN_REVIEW');
    expect((taken.body as ProductReviewBody).product.reviewDeadlineAt).not.toBeNull();

    const noReason = await moderator
      .post(`/api/admin/moderation/products/${productId}/request-changes`)
      .send({})
      .expect(422);
    expect((noReason.body as ErrorBody).code).toBe('MODERATION_REASON_REQUIRED');

    const unknown = await moderator
      .post(`/api/admin/moderation/products/${productId}/request-changes`)
      .send({ decisionCode: 'NOPE' })
      .expect(422);
    expect((unknown.body as ErrorBody).code).toBe('MODERATION_REASON_UNKNOWN');

    const requested = await moderator
      .post(`/api/admin/moderation/products/${productId}/request-changes`)
      .send({
        internalReason: 'описание не соответствует фото',
        fieldReasons: { description: ['MISLEADING'] },
      })
      .expect(201);
    const reviewBody = requested.body as ProductReviewBody;
    expect(reviewBody.product.reviewState).toBe('CHANGES_REQUESTED');
    expect(reviewBody.events[reviewBody.events.length - 1]).toMatchObject({
      action: 'REQUEST_CHANGES',
      fieldReasons: { description: ['MISLEADING'] },
      scope: 'PRODUCT',
      policyVersion: 'v1',
    });

    const letter = await prisma.notificationOutbox.findFirst({
      where: { recipientUserId: brandUserId, templateCode: 'moderation.changes_requested' },
    });
    expect(letter).not.toBeNull();
    expect(letter?.recipientEmail).toBe(brandEmail);

    // Публикация на исправлении закрыта до повторной подачи и одобрения.
    const blocked = await brand.post(`/api/seller/products/${productId}/publish`).expect(422);
    expect((blocked.body as ErrorBody).code).toBe('QUALITY_CHANGES_REQUIRED');

    const resubmitted = await submit(productId);
    expect(resubmitted.reviewState).toBe('PENDING');

    const approved = await moderator
      .post(`/api/admin/moderation/products/${productId}/approve`)
      .send({})
      .expect(201);
    expect((approved.body as ProductReviewBody).product.reviewState).toBe('AUTO_REVIEW');

    await brand.post(`/api/seller/products/${productId}/publish`).expect(201);
  });

  it('скрытие из очереди убирает товар с витрины и пишет письмо', async () => {
    const created = await createProduct({ title: `Товар под скрытие ${runId}` });
    await submit(created.id);

    const hidden = await moderator
      .post(`/api/admin/moderation/products/${created.id}/hide`)
      .send({ decisionCode: 'COUNTERFEIT', publicMessage: 'Признаки реплики бренда' })
      .expect(201);
    const reviewBody = hidden.body as ProductReviewBody;
    expect(reviewBody.product.moderationHiddenAt).not.toBeNull();
    expect(reviewBody.product.reviewState).toBe('CHANGES_REQUESTED');
    expect(reviewBody.events[reviewBody.events.length - 1]).toMatchObject({
      action: 'HIDE',
      decisionCode: 'COUNTERFEIT',
    });

    const letter = await prisma.notificationOutbox.findFirst({
      where: { recipientUserId: brandUserId, templateCode: 'moderation.hidden' },
    });
    expect(letter).not.toBeNull();
  });

  it('после лимита первых товаров карточка проходит автопроверку, а риск-категория ждёт модератора', async () => {
    const already = await prisma.product.count({ where: { shopId, reviewState: { not: 'NONE' } } });
    for (let index = already; index < 10; index += 1) {
      const created = await createProduct({ title: `Товар лимита ${index} ${runId}` });
      expect((await submit(created.id)).reviewState).toBe('PENDING');
    }

    const auto = await createProduct({ title: `Одиннадцатый товар ${runId}` });
    expect((await submit(auto.id)).reviewState).toBe('AUTO_REVIEW');

    const risky = await createProduct({
      categoryId: riskId,
      title: `Рискованный товар ${runId}`,
    });
    expect((await submit(risky.id)).reviewState).toBe('PENDING');

    // Очередь: риск-категория выше товаров нового бренда, `state` и `age` фильтруют.
    const queue = await moderator.get('/api/admin/moderation/products').query({ shopId }).expect(200);
    const risks = (queue.body as QueueItemBody[]).map((item) => item.risk);
    expect(risks[0]).toBe('HIGH');
    expect(risks.map(riskWeight)).toEqual(risks.map(riskWeight).sort((left, right) => right - left));

    const inReview = await moderator
      .get('/api/admin/moderation/products')
      .query({ shopId, state: 'IN_REVIEW' })
      .expect(200);
    expect((inReview.body as QueueItemBody[]).map((item) => item.product.id)).not.toContain(auto.id);

    const older = await moderator
      .get('/api/admin/moderation/products')
      .query({ shopId, age: 1 })
      .expect(200);
    expect((older.body as QueueItemBody[]).map((item) => item.product.id)).not.toContain(risky.id);
  });
});

/** Вес риска для проверки сортировки очереди. */
function riskWeight(risk: string): number {
  return risk === 'HIGH' ? 2 : risk === 'NEW_SHOP' ? 1 : 0;
}

