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
const rootSlug = `e2e-attr-root-${runId}`;
const childSlug = `e2e-attr-child-${runId}`;
const otherSlug = `e2e-attr-other-${runId}`;
const shopSlug = `e2e-attr-shop-${runId}`;
const brandEmail = `e2e-attr-brand-${runId}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface SellerProductBody {
  readonly id: string;
  readonly status: string;
  readonly categoryId: string;
  readonly attributes: Record<string, unknown>;
}

interface ErrorBody {
  readonly code: string;
  readonly details?: Record<string, unknown>;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let shopId = '';
let childId = '';
let otherRootId = '';
let draftId = '';
let filledId = '';
let secondDraftId = '';
const accountIds: string[] = [];
const categoryIds: string[] = [];
const definitionIds: string[] = [];

function productPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    categoryId: childId,
    title: `Товар словаря ${runId}`,
    description: 'Описание товара для проверки характеристик категории.',
    materials: ['хлопок'],
    tags: [],
    imageUrls: [],
    variants: [{ title: 'Основной', priceMinor: 150_000, stockQty: 3 }],
    ...overrides,
  };
}

describe('Этап 1.2 программы: характеристики товара у продавца', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E корень', path: `/${rootSlug}/`, depth: 0, position: 0 },
    });
    const child = await prisma.category.create({
      data: {
        slug: childSlug,
        name: 'E2E лист',
        parentId: root.id,
        path: `/${rootSlug}/${childSlug}/`,
        depth: 1,
        position: 0,
      },
    });
    childId = child.id;
    const other = await prisma.category.create({
      data: { slug: otherSlug, name: 'E2E другая ветка', path: `/${otherSlug}/`, depth: 0 },
    });
    otherRootId = other.id;
    categoryIds.push(root.id, child.id, other.id);

    const material = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        isRequired: true,
        includeDescendants: true,
        options: {
          create: [
            { value: 'Хлопок', slug: 'hlopok', position: 0 },
            { value: 'Лён', slug: 'len', position: 1 },
          ],
        },
      },
    });
    const size = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: 'razmer',
        name: 'Размер',
        type: 'SELECT',
        isRequired: true,
        includeDescendants: true,
        options: { create: [{ value: 'M', slug: 'm', position: 0 }] },
      },
    });
    const color = await prisma.attributeDefinition.create({
      data: {
        categoryId: other.id,
        code: 'cvet',
        name: 'Цвет',
        type: 'SELECT',
        includeDescendants: true,
        options: { create: [{ value: 'Белый', slug: 'belyj', position: 0 }] },
      },
    });
    definitionIds.push(material.id, size.id, color.id);

    brand = request.agent(server);
    const session = await registerUser(brand, brandEmail);
    accountIds.push(session.userId);
    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская словаря', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);
  });

  afterAll(async () => {
    const products = await prisma.product.findMany({ where: { shopId }, select: { id: true } });
    const productIds = products.map((product) => product.id);
    if (productIds.length > 0) {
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
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    }
    await prisma.attributeDefinition.deleteMany({ where: { id: { in: definitionIds } } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.searchCategory.deleteMany({
      where: { slug: { in: [rootSlug, childSlug, otherSlug] } },
    });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('черновик без обязательных характеристик сохраняется, но не публикуется', async () => {
    const created = await brand
      .post('/api/seller/products')
      .send(productPayload({ title: `Черновик словаря ${runId}` }))
      .expect(201);
    const draft = created.body as SellerProductBody;
    draftId = draft.id;
    expect(draft.attributes).toEqual({});

    const publish = await brand.post(`/api/seller/products/${draftId}/publish`).expect(422);
    const error = publish.body as ErrorBody;
    expect(error.code).toBe('ATTRIBUTE_REQUIRED');
    expect(error.details).toEqual({ missing: ['material', 'razmer'] });

    const check = await prisma.product.findUnique({ where: { id: draftId } });
    expect(check?.status).toBe('DRAFT');
  });

  it('неизвестный код и неверная форма значения отклоняются без создания товара', async () => {
    const unknownCode = await brand
      .post('/api/seller/products')
      .send(productPayload({ title: `Чужой код ${runId}`, attributes: { cvet: 'belyj' } }))
      .expect(422);
    expect((unknownCode.body as ErrorBody).code).toBe('ATTRIBUTE_DEFINITION_NOT_FOUND');
    expect((unknownCode.body as ErrorBody).details).toEqual({ code: 'cvet' });

    const badOption = await brand
      .post('/api/seller/products')
      .send(productPayload({ title: `Чужое значение ${runId}`, attributes: { material: ['shelk'] } }))
      .expect(422);
    expect((badOption.body as ErrorBody).code).toBe('ATTRIBUTE_VALUE_INVALID');

    const notArray = await brand
      .post('/api/seller/products')
      .send(productPayload({ title: `Не массив ${runId}`, attributes: { material: 'hlopok' } }))
      .expect(422);
    expect((notArray.body as ErrorBody).code).toBe('ATTRIBUTE_VALUE_INVALID');

    const products = await prisma.product.count({ where: { shopId } });
    expect(products).toBe(1);
  });

  it('создание с валидными значениями, замена в PATCH и публикация', async () => {
    const created = await brand
      .post('/api/seller/products')
      .send(
        productPayload({
          title: `Заполненный товар ${runId}`,
          attributes: { material: ['hlopok', 'len'], razmer: 'm' },
        }),
      )
      .expect(201);
    const product = created.body as SellerProductBody;
    filledId = product.id;
    expect(product.attributes).toEqual({ material: ['hlopok', 'len'], razmer: 'm' });

    const patched = await brand
      .patch(`/api/seller/products/${filledId}`)
      .send({ attributes: { material: ['len'], razmer: 'm' } })
      .expect(200);
    expect((patched.body as SellerProductBody).attributes).toEqual({
      material: ['len'],
      razmer: 'm',
    });

    const published = await brand.post(`/api/seller/products/${filledId}/publish`).expect(201);
    expect((published.body as SellerProductBody).status).toBe('PUBLISHED');
  });

  it('смена категории: без attributes при несовместимых значениях — 422, с attributes — 200', async () => {
    const withoutAttributes = await brand
      .patch(`/api/seller/products/${filledId}`)
      .send({ categoryId: otherRootId })
      .expect(422);
    expect((withoutAttributes.body as ErrorBody)).toMatchObject({
      code: 'ATTRIBUTE_VALUE_INVALID',
      details: { reason: 'CATEGORY_CHANGED' },
    });

    const moved = await brand
      .patch(`/api/seller/products/${filledId}`)
      .send({ categoryId: otherRootId, attributes: { cvet: 'belyj' } })
      .expect(200);
    expect((moved.body as SellerProductBody).attributes).toEqual({ cvet: 'belyj' });

    const back = await brand
      .patch(`/api/seller/products/${filledId}`)
      .send({ categoryId: childId, attributes: { material: ['hlopok'], razmer: 'm' } })
      .expect(200);
    expect((back.body as SellerProductBody).attributes).toEqual({
      material: ['hlopok'],
      razmer: 'm',
    });
  });

  it('массовая публикация без обязательных характеристик попадает в failed', async () => {
    const created = await brand
      .post('/api/seller/products')
      .send(productPayload({ title: `Массовый черновик ${runId}` }))
      .expect(201);
    secondDraftId = (created.body as SellerProductBody).id;

    const first = await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [secondDraftId], action: 'publish' })
      .expect(200);
    expect(first.body).toMatchObject({
      updated: [],
      failed: [{ productId: secondDraftId, code: 'ATTRIBUTE_REQUIRED' }],
    });

    await brand
      .patch(`/api/seller/products/${secondDraftId}`)
      .send({ attributes: { material: ['hlopok'], razmer: 'm' } })
      .expect(200);
    const second = await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [secondDraftId], action: 'publish' })
      .expect(200);
    expect(second.body).toMatchObject({ updated: [secondDraftId], failed: [] });
  });

  it('копия товара наследует характеристики и публикуется', async () => {
    const copy = await brand
      .post(`/api/seller/products/${filledId}/duplicate`)
      .send({})
      .expect(201);
    const copied = copy.body as SellerProductBody;
    expect(copied.attributes).toEqual({ material: ['hlopok'], razmer: 'm' });

    const published = await brand.post(`/api/seller/products/${copied.id}/publish`).expect(201);
    expect((published.body as SellerProductBody).status).toBe('PUBLISHED');
  });
});
