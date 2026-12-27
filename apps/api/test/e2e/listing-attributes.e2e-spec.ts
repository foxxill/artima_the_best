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
const rootSlug = `e2e-filter-root-${runId}`;
const childSlug = `e2e-filter-child-${runId}`;
const hiddenRootSlug = `e2e-filter-hidden-${runId}`;
const hiddenChildSlug = `e2e-filter-hidden-child-${runId}`;
const shopSlug = `e2e-filter-shop-${runId}`;
const brandEmail = `e2e-filter-brand-${runId}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface ListingItem {
  readonly id: string;
  readonly slug: string;
  readonly priceFromMinor: number;
}

interface ListingBody {
  readonly items: readonly ListingItem[];
  readonly nextCursor: string | null;
}

interface ErrorBody {
  readonly code: string;
  readonly details?: { readonly attributes?: readonly { code: string; reason: string }[] };
}

/** Характеристика в публичной карточке товара (этап 1.4, `PDP-09`). */
interface CardAttribute {
  readonly code: string;
  readonly name: string;
  readonly type: string;
  readonly unit: string | null;
  readonly value: unknown;
}

interface CardBody {
  readonly attributes: readonly CardAttribute[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let shopId = '';
let childId = '';
let hiddenRootId = '';

let materialId = '';
let sizeId = '';
let yearId = '';
let handmadeId = '';
const productIds: string[] = [];
const categoryIds: string[] = [];
const definitionIds: string[] = [];
const accountIds: string[] = [];
const ids: Record<string, string> = {};

async function createProduct(input: {
  key: string;
  categoryId: string;
  slug: string;
  title: string;
  priceFromMinor: number;
}): Promise<string> {
  const product = await prisma.product.create({
    data: {
      shopId,
      categoryId: input.categoryId,
      slug: input.slug,
      title: input.title,
      description: `Товар фильтра ${input.key}`,
      materials: ['шерсть'],
      tags: [],
      imageUrls: [],
      status: 'PUBLISHED',
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      priceFromMinor: input.priceFromMinor,
    },
  });
  productIds.push(product.id);
  ids[input.key] = product.id;
  return product.id;
}

describe('Этап 1.3: фильтры листинга по характеристикам', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E фильтр', path: `/${rootSlug}/`, depth: 0, position: 0 },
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
    const hiddenRoot = await prisma.category.create({
      data: {
        slug: hiddenRootSlug,
        name: 'E2E скрытый корень',
        path: `/${hiddenRootSlug}/`,
        depth: 0,
        position: 1,
        isActive: false,
      },
    });
    const hiddenChild = await prisma.category.create({
      data: {
        slug: hiddenChildSlug,
        name: 'E2E скрытый лист',
        parentId: hiddenRoot.id,
        path: `/${hiddenRootSlug}/${hiddenChildSlug}/`,
        depth: 1,
        position: 0,
      },
    });
    childId = child.id;
    hiddenRootId = hiddenRoot.id;

    categoryIds.push(root.id, child.id, hiddenRoot.id, hiddenChild.id);

    const material = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        isFilterable: true,
        includeDescendants: true,
        options: {
          create: [
            { value: 'Хлопок', slug: 'hlopok', position: 0 },
            { value: 'Лён', slug: 'len', position: 1 },
          ],
        },
      },
      include: { options: true },
    });
    const size = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: 'razmer',
        name: 'Размер',
        type: 'SELECT',
        isFilterable: true,
        includeDescendants: true,
        options: {
          create: [
            { value: 'M', slug: 'm', position: 0 },
            { value: 'L', slug: 'l', position: 1 },
          ],
        },
      },
      include: { options: true },
    });
    const year = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: 'god',
        name: 'Год',
        type: 'NUMBER',
        unit: 'год',
        isFilterable: true,
        includeDescendants: true,
      },
    });
    const handmade = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: 'ruchnaya',
        name: 'Ручная работа',
        type: 'BOOL',
        isFilterable: true,
        includeDescendants: true,
      },
    });
    materialId = material.id;
    sizeId = size.id;
    yearId = year.id;
    handmadeId = handmade.id;
    definitionIds.push(material.id, size.id, year.id, handmade.id);

    brand = request.agent(server);
    const session = await registerUser(brand, brandEmail);
    accountIds.push(session.userId);
    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская фильтров', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);

    const p1 = await createProduct({
      key: 'p1',
      categoryId: child.id,
      slug: `filter-p1-${runId}`,
      title: 'Плед хлопковый M',
      priceFromMinor: 100_000,
    });
    const p2 = await createProduct({
      key: 'p2',
      categoryId: child.id,
      slug: `filter-p2-${runId}`,
      title: 'Плед льняной L',
      priceFromMinor: 200_000,
    });
    const p4 = await createProduct({
      key: 'p4',
      categoryId: hiddenChild.id,
      slug: `filter-p4-${runId}`,
      title: 'Плед скрытой ветки',
      priceFromMinor: 150_000,
    });

    const optionIds = new Map(material.options.map((option) => [option.slug, option.id]));
    const sizeIds = new Map(size.options.map((option) => [option.slug, option.id]));
    await prisma.productAttribute.createMany({
      data: [
        { productId: p1, definitionId: materialId, optionId: optionIds.get('hlopok') ?? '' },
        { productId: p1, definitionId: sizeId, optionId: sizeIds.get('m') ?? '' },
        { productId: p1, definitionId: yearId, valueNumber: 2021 },
        { productId: p1, definitionId: handmadeId, valueBool: true },
        { productId: p2, definitionId: materialId, optionId: optionIds.get('len') ?? '' },
        { productId: p2, definitionId: sizeId, optionId: sizeIds.get('l') ?? '' },
        { productId: p2, definitionId: yearId, valueNumber: 2019 },
        { productId: p2, definitionId: handmadeId, valueBool: false },
        { productId: p4, definitionId: materialId, optionId: optionIds.get('hlopok') ?? '' },
      ],
    });
  });

  afterAll(async () => {
    await prisma.productAttribute.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.attributeDefinition.deleteMany({ where: { id: { in: definitionIds } } });
    await prisma.searchCategory.deleteMany({
      where: { slug: { in: [rootSlug, childSlug, hiddenRootSlug, hiddenChildSlug] } },
    });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('без фильтра отдаёт товары и скрывает скрытую ветку категорий', async () => {
    const response = await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, limit: '48' })
      .expect(200);
    const body = response.body as ListingBody;

    expect(body.items.map((item) => item.id).sort()).toEqual([ids.p1, ids.p2].sort());
  });

  it('MULTISELECT и SELECT: значения кода — OR, повторные параметры и запятые', async () => {
    const one = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[material]': 'hlopok' })
      .expect(200)).body as ListingBody;
    expect(one.items.map((item) => item.id)).toEqual([ids.p1]);

    const csv = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[material]': 'hlopok,len' })
      .expect(200)).body as ListingBody;
    expect(csv.items.map((item) => item.id).sort()).toEqual([ids.p1, ids.p2].sort());

    const repeated = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[material]': ['hlopok', 'len'] })
      .expect(200)).body as ListingBody;
    expect(repeated.items.map((item) => item.id).sort()).toEqual([ids.p1, ids.p2].sort());

    const size = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[razmer]': 'l' })
      .expect(200)).body as ListingBody;
    expect(size.items.map((item) => item.id)).toEqual([ids.p2]);
  });

  it('NUMBER, BOOL и AND между кодами', async () => {
    const range = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[god]': '2020..2022' })
      .expect(200)).body as ListingBody;
    expect(range.items.map((item) => item.id)).toEqual([ids.p1]);

    const open = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[god]': '..2020' })
      .expect(200)).body as ListingBody;
    expect(open.items.map((item) => item.id)).toEqual([ids.p2]);

    const bool = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[ruchnaya]': 'true' })
      .expect(200)).body as ListingBody;
    expect(bool.items.map((item) => item.id)).toEqual([ids.p1]);

    const both = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[material]': 'len', 'attr[razmer]': 'l' })
      .expect(200)).body as ListingBody;
    expect(both.items.map((item) => item.id)).toEqual([ids.p2]);

    const none = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, 'attr[material]': 'hlopok', 'attr[razmer]': 'l' })
      .expect(200)).body as ListingBody;
    expect(none.items).toEqual([]);
  });

  it('keyset-курсор работает вместе с фильтром', async () => {
    const first = (await request(server)
      .get('/api/products')
      .query({
        shop: shopSlug,
        sort: 'price_asc',
        limit: '1',
        'attr[material]': 'hlopok,len',
      })
      .expect(200)).body as ListingBody;
    expect(first.items.map((item) => item.id)).toEqual([ids.p1]);
    expect(first.nextCursor).toBeTruthy();

    const second = (await request(server)
      .get('/api/products')
      .query({
        shop: shopSlug,
        sort: 'price_asc',
        limit: '1',
        cursor: first.nextCursor ?? '',
        'attr[material]': 'hlopok,len',
      })
      .expect(200)).body as ListingBody;
    expect(second.items.map((item) => item.id)).toEqual([ids.p2]);
  });

  it('неизвестный код, нефильтруемое, неподдерживаемый тип и плохие значения — 422', async () => {
    const care = await prisma.attributeDefinition.create({
      data: { categoryId: childId, code: 'uhod', name: 'Уход', type: 'TEXT' },
    });
    const dimensions = await prisma.attributeDefinition.create({
      data: {
        categoryId: childId,
        code: 'gabarit',
        name: 'Габариты',
        type: 'DIMENSIONS',
        unit: 'см',
        isFilterable: true,
      },
    });
    definitionIds.push(care.id, dimensions.id);

    const cases: readonly [{ [key: string]: string }, string][] = [
      [{ 'attr[cvet]': 'belyj' }, 'UNKNOWN'],
      [{ 'attr[uhod]': 'ручная' }, 'NOT_FILTERABLE'],
      [{ 'attr[gabarit]': '30..40' }, 'UNSUPPORTED_TYPE'],
      [{ 'attr[material]': 'shelk' }, 'VALUE_INVALID'],
      [{ 'attr[god]': '20..10' }, 'VALUE_INVALID'],
    ];

    for (const [query, reason] of cases) {
      const response = await request(server)
        .get('/api/products')
        .query({ shop: shopSlug, ...query })
        .expect(422);
      const body = response.body as ErrorBody;
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.details?.attributes?.[0]?.reason).toBe(reason);
    }
  });

  it('скрытый предок скрывает листинг, фильтр категории и карточку товара', async () => {
    const filtered = (await request(server)
      .get('/api/products')
      .query({ shop: shopSlug, category: hiddenChildSlug })
      .expect(200)).body as ListingBody;
    expect(filtered.items).toEqual([]);

    await request(server)
      .get(`/api/shops/${shopSlug}/products/filter-p4-${runId}`)
      .expect(404);

    await prisma.category.update({ where: { id: hiddenRootId }, data: { isActive: true } });
    try {
      const visible = (await request(server)
        .get('/api/products')
        .query({ shop: shopSlug, category: hiddenChildSlug })
        .expect(200)).body as ListingBody;
      expect(visible.items.map((item) => item.id)).toEqual([ids.p4]);

      await request(server)
        .get(`/api/shops/${shopSlug}/products/filter-p4-${runId}`)
        .expect(200);
    } finally {
      await prisma.category.update({ where: { id: hiddenRootId }, data: { isActive: false } });
    }
  });

  it('карточка отдаёт характеристики, разрешённые на сервере', async () => {
    const card = (await request(server)
      .get(`/api/shops/${shopSlug}/products/filter-p1-${runId}`)
      .expect(200)).body as CardBody;
    const byCode = new Map(card.attributes.map((attribute) => [attribute.code, attribute]));

    expect(byCode.get('material')).toEqual({
      code: 'material',
      name: 'Материал',
      type: 'MULTISELECT',
      unit: null,
      value: ['Хлопок'],
    });
    expect(byCode.get('razmer')).toMatchObject({ type: 'SELECT', value: 'M' });
    expect(byCode.get('god')).toMatchObject({ type: 'NUMBER', unit: 'год', value: 2021 });
    expect(byCode.get('ruchnaya')).toMatchObject({ type: 'BOOL', value: true });

    // Товар без значений отдаёт пустой массив, а не отсутствие поля.
    await createProduct({
      key: 'p5',
      categoryId: childId,
      slug: `filter-p5-${runId}`,
      title: 'Плед без характеристик',
      priceFromMinor: 300_000,
    });
    const bare = (await request(server)
      .get(`/api/shops/${shopSlug}/products/filter-p5-${runId}`)
      .expect(200)).body as CardBody;
    expect(bare.attributes).toEqual([]);
  });
});
