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
const rootSlug = `e2e-listings-root-${runId}`;
const childSlug = `e2e-listings-child-${runId}`;
const otherRootSlug = `e2e-listings-other-${runId}`;
const shopSlug = `e2e-listings-shop-${runId}`;
const secondShopSlug = `e2e-listings-shop2-${runId}`;
const brandEmail = `e2e-listings-brand-${runId}@example.com`;
const secondBrandEmail = `e2e-listings-brand2-${runId}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface ListingItem {
  readonly id: string;
  readonly slug: string;
  readonly priceFromMinor: number;
}

interface ListingFacets {
  readonly categories: readonly { slug: string; name: string; count: number }[];
  readonly brands: readonly { slug: string; name: string; city: string | null; count: number }[];
  readonly cities: readonly { city: string; count: number }[];
  readonly availability: readonly { mode: string; count: number }[];
  readonly leadDays: readonly { maxDays: number | null; count: number }[];
  readonly attributes: readonly {
    code: string;
    name: string;
    type: string;
    options: readonly { slug: string; name: string; count: number }[];
  }[];
}

interface ListingBody {
  readonly items: readonly ListingItem[];
  readonly nextCursor: string | null;
  readonly total: number;
  readonly facets: ListingFacets;
}

interface ErrorBody {
  readonly code: string;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let shopId = '';
let secondShopId = '';
let materialId = '';
const productIds: string[] = [];
const categoryIds: string[] = [];
const definitionIds: string[] = [];
const accountIds: string[] = [];
const ids: Record<string, string> = {};

async function createProduct(input: {
  key: string;
  shopId: string;
  categoryId: string;
  slug: string;
  title: string;
  priceFromMinor: number;
  publishedAt: string;
  salesCount: number;
  tags?: readonly string[];
  availabilityMode?: 'IN_STOCK' | 'MADE_TO_ORDER';
  productionDaysMin?: number;
  productionDaysMax?: number;
  leadTimeDays?: number;
}): Promise<string> {
  const product = await prisma.product.create({
    data: {
      shopId: input.shopId,
      categoryId: input.categoryId,
      slug: input.slug,
      title: input.title,
      description: `Товар листинга ${input.key}`,
      materials: ['шерсть'],
      tags: [...(input.tags ?? [])],
      imageUrls: [],
      status: 'PUBLISHED',
      publishedAt: new Date(input.publishedAt),
      priceFromMinor: input.priceFromMinor,
      salesCount: input.salesCount,
      availabilityMode: input.availabilityMode ?? 'IN_STOCK',
      productionDaysMin: input.productionDaysMin ?? null,
      productionDaysMax: input.productionDaysMax ?? null,
      leadTimeDays: input.leadTimeDays ?? null,
    },
  });
  productIds.push(product.id);
  ids[input.key] = product.id;
  return product.id;
}

async function createShop(agent: Agent, email: string, slug: string, city: string): Promise<string> {
  const session = await registerUser(agent, email);
  accountIds.push(session.userId);
  const response = await agent
    .post('/api/shops')
    .send({ name: `Мастерская ${slug}`, slug, city, pickupAvailable: true })
    .expect(201);
  const id = response.body.shop.id as string;
  await approveShop(app, id);
  return id;
}

describe('Этап 4.2: листинги — фильтры, сортировки, фасеты, счётчик', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E листинг', path: `/${rootSlug}/`, depth: 0, position: 0 },
    });
    const child = await prisma.category.create({
      data: {
        slug: childSlug,
        name: 'E2E подкатегория',
        parentId: root.id,
        path: `/${rootSlug}/${childSlug}/`,
        depth: 1,
        position: 0,
      },
    });
    const otherRoot = await prisma.category.create({
      data: {
        slug: otherRootSlug,
        name: 'E2E другой раздел',
        path: `/${otherRootSlug}/`,
        depth: 0,
        position: 1,
      },
    });
    categoryIds.push(root.id, child.id, otherRoot.id);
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
    materialId = material.id;
    definitionIds.push(material.id);

    const brand = request.agent(server);
    shopId = await createShop(brand, brandEmail, shopSlug, 'Пермь');
    const secondBrand = request.agent(server);
    secondShopId = await createShop(secondBrand, secondBrandEmail, secondShopSlug, 'Москва');

    const p1 = await createProduct({
      key: 'p1',
      shopId,
      categoryId: child.id,
      slug: `listings-p1-${runId}`,
      title: 'Плед хлопковый',
      priceFromMinor: 100_000,
      publishedAt: '2026-01-01T00:00:00.000Z',
      salesCount: 5,
      tags: ['лимит'],
    });
    const p2 = await createProduct({
      key: 'p2',
      shopId,
      categoryId: child.id,
      slug: `listings-p2-${runId}`,
      title: 'Плед льняной под заказ',
      priceFromMinor: 200_000,
      publishedAt: '2026-01-03T00:00:00.000Z',
      salesCount: 1,
      tags: ['кастом'],
      availabilityMode: 'MADE_TO_ORDER',
      productionDaysMin: 3,
      productionDaysMax: 5,
    });
    await createProduct({
      key: 'p3',
      shopId: secondShopId,
      categoryId: root.id,
      slug: `listings-p3-${runId}`,
      title: 'Плед долгой отправки',
      priceFromMinor: 300_000,
      publishedAt: '2026-01-02T00:00:00.000Z',
      salesCount: 0,
      leadTimeDays: 10,
    });

    const optionIds = new Map(material.options.map((option) => [option.slug, option.id]));
    await prisma.productAttribute.createMany({
      data: [
        { productId: p1, definitionId: materialId, optionId: optionIds.get('hlopok') ?? '' },
        { productId: p2, definitionId: materialId, optionId: optionIds.get('len') ?? '' },
      ],
    });
  });

  afterAll(async () => {
    await prisma.productAttribute.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.attributeDefinition.deleteMany({ where: { id: { in: definitionIds } } });
    await prisma.searchCategory.deleteMany({
      where: { slug: { in: [rootSlug, childSlug, otherRootSlug] } },
    });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    for (const id of [shopId, secondShopId]) {
      await prisma.shopModerationEvent.deleteMany({ where: { shopId: id } });
      await prisma.brandApplication.deleteMany({ where: { shopId: id } });
      await prisma.shop.deleteMany({ where: { id } });
    }
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  async function listings(query: Record<string, string>): Promise<ListingBody> {
    const response = await request(server)
      .get('/api/listings')
      .query({ category: rootSlug, ...query })
      .expect(200);
    return response.body as ListingBody;
  }


  it('«Рекомендуем» по умолчанию: продажи, затем свежесть; счётчик и фасеты', async () => {
    const body = await listings({});

    expect(body.items.map((item) => item.id)).toEqual([ids.p1, ids.p2, ids.p3]);
    expect(body.total).toBe(3);
    expect(body.nextCursor).toBeNull();

    expect(body.facets.categories).toEqual(
      expect.arrayContaining([
        { slug: childSlug, name: 'E2E подкатегория', count: 2 },
        { slug: rootSlug, name: 'E2E листинг', count: 1 },
      ]),
    );
    expect(body.facets.brands).toEqual([
      { slug: shopSlug, name: `Мастерская ${shopSlug}`, city: 'Пермь', count: 2 },
      { slug: secondShopSlug, name: `Мастерская ${secondShopSlug}`, city: 'Москва', count: 1 },
    ]);
    expect(body.facets.cities).toEqual([
      { city: 'Пермь', count: 2 },
      { city: 'Москва', count: 1 },
    ]);
    expect(body.facets.availability).toEqual(
      expect.arrayContaining([
        { mode: 'IN_STOCK', count: 2 },
        { mode: 'MADE_TO_ORDER', count: 1 },
      ]),
    );
    expect(body.facets.leadDays).toEqual([
      { maxDays: 1, count: 1 },
      { maxDays: 7, count: 1 },
      { maxDays: 14, count: 1 },
    ]);
    expect(body.facets.attributes).toEqual([
      {
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        options: [
          { slug: 'hlopok', name: 'Хлопок', count: 1 },
          { slug: 'len', name: 'Лён', count: 1 },
        ],
      },
    ]);
  });

  it('все сортировки: new, price_asc, price_desc, fast_shipping', async () => {
    const fresh = await listings({ sort: 'new' });
    expect(fresh.items.map((item) => item.id)).toEqual([ids.p2, ids.p3, ids.p1]);

    const cheap = await listings({ sort: 'price_asc' });
    expect(cheap.items.map((item) => item.id)).toEqual([ids.p1, ids.p2, ids.p3]);

    const expensive = await listings({ sort: 'price_desc' });
    expect(expensive.items.map((item) => item.id)).toEqual([ids.p3, ids.p2, ids.p1]);

    const fast = await listings({ sort: 'fast_shipping' });
    expect(fast.items.map((item) => item.id)).toEqual([ids.p1, ids.p2, ids.p3]);
  });

  it('фильтры: бренд, город, наличие, срок отправки, цена, теги, характеристики, подкатегория', async () => {
    const byBrand = await listings({ brand: shopSlug });
    expect(byBrand.items.map((item) => item.id)).toEqual([ids.p1, ids.p2]);
    expect(byBrand.total).toBe(2);
    // Фасет бренда не сужается собственным фильтром: витрина показывает соседние бренды.
    expect(byBrand.facets.brands.map((brand) => brand.slug)).toEqual([shopSlug, secondShopSlug]);

    const byCity = await listings({ city: 'пермь' });
    expect(byCity.items.map((item) => item.id)).toEqual([ids.p1, ids.p2]);

    const byAvailability = await listings({ availability: 'IN_STOCK' });
    expect(byAvailability.items.map((item) => item.id)).toEqual([ids.p1, ids.p3]);
    expect(byAvailability.facets.availability).toEqual(
      expect.arrayContaining([
        { mode: 'IN_STOCK', count: 2 },
        { mode: 'MADE_TO_ORDER', count: 1 },
      ]),
    );

    const byLeadDays = await listings({ maxLeadDays: '5' });
    expect(byLeadDays.items.map((item) => item.id)).toEqual([ids.p1, ids.p2]);

    const byPrice = await listings({ minPriceMinor: '150000', maxPriceMinor: '250000' });
    expect(byPrice.items.map((item) => item.id)).toEqual([ids.p2]);

    const byTag = await listings({ tags: 'лимит' });
    expect(byTag.items.map((item) => item.id)).toEqual([ids.p1]);

    const byAttribute = await listings({ 'attr[material]': 'hlopok' });
    expect(byAttribute.items.map((item) => item.id)).toEqual([ids.p1]);

    const bySub = await listings({ sub: childSlug });
    expect(bySub.items.map((item) => item.id)).toEqual([ids.p1, ids.p2]);

    const combined = await listings({
      brand: shopSlug,
      availability: 'MADE_TO_ORDER',
      maxLeadDays: '7',
      'attr[material]': 'len',
    });
    expect(combined.items.map((item) => item.id)).toEqual([ids.p2]);
    expect(combined.total).toBe(1);
  });


  it('keyset-курсор работает для «Рекомендуем» и «Быстрая отправка»', async () => {
    for (const sort of ['recommended', 'fast_shipping'] as const) {
      const first = await listings({ sort, limit: '1' });
      expect(first.items.map((item) => item.id)).toEqual([ids.p1]);
      expect(first.nextCursor).toBeTruthy();

      const second = await listings({
        sort,
        limit: '1',
        cursor: first.nextCursor ?? '',
      });
      expect(second.items.map((item) => item.id)).toEqual([ids.p2]);

      const third = await listings({
        sort,
        limit: '1',
        cursor: second.nextCursor ?? '',
      });
      expect(third.items.map((item) => item.id)).toEqual([ids.p3]);
      expect(third.nextCursor).toBeNull();
    }
  });

  it('битый курсор и курсор чужой сортировки — 422 INVALID_CURSOR', async () => {
    const broken = await request(server)
      .get('/api/listings')
      .query({ category: rootSlug, cursor: 'not-a-cursor' })
      .expect(422);
    expect((broken.body as ErrorBody).code).toBe('INVALID_CURSOR');

    const fresh = await listings({ sort: 'new', limit: '1' });
    const foreign = await request(server)
      .get('/api/listings')
      .query({ category: rootSlug, sort: 'recommended', cursor: fresh.nextCursor ?? '' })
      .expect(422);
    expect((foreign.body as ErrorBody).code).toBe('INVALID_CURSOR');
  });

  it('неизвестные значения фильтров — 422 VALIDATION_ERROR', async () => {
    const cases: readonly Record<string, string>[] = [
      { availability: 'UNKNOWN' },
      { maxLeadDays: '999' },
      { minPriceMinor: '500', maxPriceMinor: '100' },
      { sort: 'popular' },
      { 'attr[material]': 'shelk' },
    ];

    for (const query of cases) {
      const response = await request(server)
        .get('/api/listings')
        .query({ category: rootSlug, ...query })
        .expect(422);
      expect((response.body as ErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });

  it('неизвестный раздел и чужая подкатегория — 404 CATEGORY_NOT_FOUND', async () => {
    const unknown = await request(server)
      .get('/api/listings')
      .query({ category: `nope-${runId}` })
      .expect(404);
    expect((unknown.body as ErrorBody).code).toBe('CATEGORY_NOT_FOUND');

    const foreign = await request(server)
      .get('/api/listings')
      .query({ category: otherRootSlug, sub: childSlug })
      .expect(404);
    expect((foreign.body as ErrorBody).code).toBe('CATEGORY_NOT_FOUND');
  });
});

