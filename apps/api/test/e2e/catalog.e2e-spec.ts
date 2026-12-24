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
const parentSlug = `e2e-cat-${runId}`;
const childSlug = `e2e-child-${runId}`;
const suffix = `-${runId}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let seller1: Agent;
let seller2: Agent;
let buyer: Agent;
const shop1 = { id: '', slug: `e2e-cat-shop1${suffix}` };
const shop2 = { id: '', slug: `e2e-cat-shop2${suffix}` };
let parentCategoryId = '';
let childCategoryId = '';
const accountIds: string[] = [];
const shopIds: string[] = [];
const productIds: Record<string, string> = {};

function productBody(
  slug: string,
  priceMinor: number,
  stockQty: number | null,
  tags: string[] = ['уют'],
) {
  return {
    categoryId: childCategoryId,
    slug,
    title: `Плед ${slug}`,
    description: 'Тёплый плед крупной вязки из шерсти мериноса',
    materials: ['шерсть'],
    tags,
    imageUrls: ['https://example.com/pled.png'],
    variants: [
      { title: 'Серый 130x170', priceMinor, stockQty },
      { title: 'Бежевый 130x170', priceMinor: priceMinor + 70_000, stockQty },
    ],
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

async function createAndPublish(agent: Agent, slug: string, body: unknown) {
  const created = await agent.post('/api/seller/products').send(body).expect(201);
  productIds[slug] = created.body.id;
  await agent.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
  return created.body;
}

describe('Этап 2: каталог, листинг, публикация', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const parent = await prisma.category.create({
      data: {
        slug: parentSlug,
        name: 'E2E категория',
        path: `/${parentSlug}/`,
        depth: 0,
        position: 0,
      },
    });
    const child = await prisma.category.create({
      data: {
        slug: childSlug,
        name: 'E2E подкатегория',
        path: `/${parentSlug}/${childSlug}/`,
        depth: 1,
        position: 0,
        parentId: parent.id,
      },
    });
    parentCategoryId = parent.id;
    childCategoryId = child.id;

    seller1 = request.agent(server);
    seller2 = request.agent(server);
    buyer = request.agent(server);

    shop1.id = await loginSeller(seller1, `e2e-cat-seller1${suffix}@example.com`, shop1.slug);
    shop2.id = await loginSeller(seller2, `e2e-cat-seller2${suffix}@example.com`, shop2.slug);

    const third = await registerUser(buyer, `e2e-cat-buyer${suffix}@example.com`);
    accountIds.push(third.userId);
  });

  afterAll(async () => {
    const ids = Object.values(productIds);
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: ids } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: ids } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: ids } } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId: { in: ids } } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId: { in: ids } } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: ids } } });
    await prisma.product.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: { in: [childCategoryId, parentCategoryId] } } });
    await app?.close();
  });

  it('GET /api/categories отдаёт дерево с нашей категорией', async () => {
    const response = await request(server).get('/api/categories').expect(200);

    const parent = (response.body as Array<{ slug: string; children: Array<{ id: string }> }>).find(
      (node) => node.slug === parentSlug,
    );
    expect(parent?.children.map((child) => child.id)).toContain(childCategoryId);
  });

  it('мастер создаёт товар с вариантами: цена от минимума, первый вариант основной', async () => {
    const response = await seller1
      .post('/api/seller/products')
      .send(productBody('pled-a', 450_000, 5, ['уют', 'лимит']))
      .expect(201);

    productIds['pled-a'] = response.body.id;
    expect(response.body).toMatchObject({
      shopId: shop1.id,
      status: 'DRAFT',
      priceFromMinor: 450_000,
      publishedAt: null,
    });
    expect(
      response.body.variants.map((variant: { isDefault: boolean }) => variant.isDefault),
    ).toEqual([true, false]);
  });

  it('slug уникален в рамках мастерской, в другой мастерской он свободен', async () => {
    const conflict = await seller1
      .post('/api/seller/products')
      .send(productBody('pled-a', 100_000, 1))
      .expect(409);
    expect(conflict.body.code).toBe('PRODUCT_SLUG_TAKEN');

    const otherShop = await seller2
      .post('/api/seller/products')
      .send(productBody('pled-a', 100_000, 1))
      .expect(201);
    productIds['pled-a-shop2'] = otherShop.body.id;
  });

  it('без slug адрес строится из названия, повтор получает суффикс -2', async () => {
    const payload = {
      categoryId: childCategoryId,
      title: `Плед Авто ${runId}`,
      description: 'Тёплый плед крупной вязки из шерсти мериноса',
      materials: ['шерсть'],
      tags: ['уют'],
      imageUrls: [],
      variants: [{ title: 'Серый 130x170', priceMinor: 100_000, stockQty: 1 }],
    };
    const expected = `pled-avto-${runId}`;

    const first = await seller1.post('/api/seller/products').send(payload).expect(201);
    expect(first.body.slug).toBe(expected);
    productIds['auto-slug'] = first.body.id;

    const second = await seller1.post('/api/seller/products').send(payload).expect(201);
    expect(second.body.slug).toBe(`${expected}-2`);
    productIds['auto-slug-2'] = second.body.id;

    await seller1.post(`/api/seller/products/${first.body.id}/publish`).expect(201);
    const card = await request(server)
      .get(`/api/shops/${shop1.slug}/products/${expected}`)
      .expect(200);
    expect(card.body.slug).toBe(expected);

    // Возвращаем в черновики: ниже листинги проверяют точный состав витрины.
    await seller1.post(`/api/seller/products/${first.body.id}/unpublish`).expect(201);
  });

  it('черновик не виден ни в листинге, ни в карточке', async () => {
    const listing = await request(server)
      .get(`/api/products?category=${parentSlug}`)
      .expect(200);
    expect(listing.body.items).toEqual([]);

    const card = await request(server)
      .get(`/api/shops/${shop1.slug}/products/pled-a`)
      .expect(404);
    expect(card.body.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('публикация делает товар видимым в карточке и листинге', async () => {
    const published = await seller1
      .post(`/api/seller/products/${productIds['pled-a']}/publish`)
      .expect(201);
    expect(published.body.status).toBe('PUBLISHED');
    expect(typeof published.body.publishedAt).toBe('string');

    const card = await request(server)
      .get(`/api/shops/${shop1.slug}/products/pled-a`)
      .expect(200);
    expect(card.body).toMatchObject({
      slug: 'pled-a',
      priceFromMinor: 450_000,
      shop: { slug: shop1.slug },
      category: { slug: childSlug },
    });
    expect(card.body.variants[0]).toMatchObject({ stockQty: 5, availableQty: 5 });

    const listing = await request(server)
      .get(`/api/products?category=${parentSlug}`)
      .expect(200);
    expect(listing.body.items.map((item: { slug: string }) => item.slug)).toContain('pled-a');
  });

  it('жизненный цикл: unpublish, archive, restore и скрытие', async () => {
    await createAndPublish(seller1, 'pled-life', productBody('pled-life', 300_000, 2));
    const id = productIds['pled-life'];

    const draft = await seller1.post(`/api/seller/products/${id}/unpublish`).expect(201);
    expect(draft.body.status).toBe('DRAFT');

    const afterUnpublish = await request(server)
      .get(`/api/products?category=${parentSlug}&limit=48`)
      .expect(200);
    expect(afterUnpublish.body.items.map((item: { slug: string }) => item.slug)).not.toContain(
      'pled-life',
    );
    const hiddenCard = await request(server)
      .get(`/api/shops/${shop1.slug}/products/pled-life`)
      .expect(404);
    expect(hiddenCard.body.code).toBe('PRODUCT_NOT_FOUND');

    const archived = await seller1.post(`/api/seller/products/${id}/archive`).expect(201);
    expect(archived.body.status).toBe('ARCHIVED');

    const forbiddenPublish = await seller1
      .post(`/api/seller/products/${id}/publish`)
      .expect(412);
    expect(forbiddenPublish.body.code).toBe('INVALID_STATUS_TRANSITION');

    const restored = await seller1.post(`/api/seller/products/${id}/restore`).expect(201);
    expect(restored.body.status).toBe('DRAFT');
    await seller1.post(`/api/seller/products/${id}/publish`).expect(201);

    const hidden = await seller1
      .patch(`/api/seller/products/${id}/visibility`)
      .send({ isHidden: true })
      .expect(200);
    expect(hidden.body.isHidden).toBe(true);
    await request(server).get(`/api/shops/${shop1.slug}/products/pled-life`).expect(404);

    const visible = await seller1
      .patch(`/api/seller/products/${id}/visibility`)
      .send({ isHidden: false })
      .expect(200);
    expect(visible.body.isHidden).toBe(false);
    await request(server).get(`/api/shops/${shop1.slug}/products/pled-life`).expect(200);

    await seller2.post(`/api/seller/products/${id}/unpublish`).expect(404);

    // Убираем товар из листинга, чтобы не менять ожидания следующих тестов.
    await seller1.post(`/api/seller/products/${id}/archive`).expect(201);
  });

  it('фильтры «в наличии» и по цене работают на поддереве категорий', async () => {
    await createAndPublish(seller1, 'pled-b', productBody('pled-b', 520_000, 0));
    await createAndPublish(seller1, 'pled-c', productBody('pled-c', 100_000, null));

    const all = await request(server)
      .get(`/api/products?category=${parentSlug}&limit=48`)
      .expect(200);
    expect(all.body.items).toHaveLength(3);

    const inStock = await request(server)
      .get(`/api/products?category=${parentSlug}&inStock=true&limit=48`)
      .expect(200);
    expect(inStock.body.items.map((item: { slug: string }) => item.slug).sort()).toEqual([
      'pled-a',
      'pled-c',
    ]);

    const cheap = await request(server)
      .get(`/api/products?category=${parentSlug}&maxPriceMinor=200000&limit=48`)
      .expect(200);
    expect(cheap.body.items.map((item: { slug: string }) => item.slug)).toEqual(['pled-c']);

    const pricey = await request(server)
      .get(`/api/products?category=${parentSlug}&minPriceMinor=450000&limit=48`)
      .expect(200);
    expect(pricey.body.items.map((item: { slug: string }) => item.slug).sort()).toEqual([
      'pled-a',
      'pled-b',
    ]);
  });

  it('курсор листает без пересечений и повторов', async () => {
    const first = await request(server)
      .get(`/api/products?category=${parentSlug}&limit=1`)
      .expect(200);
    expect(first.body.items).toHaveLength(1);
    expect(typeof first.body.nextCursor).toBe('string');

    const second = await request(server)
      .get(
        `/api/products?category=${parentSlug}&limit=1&cursor=${encodeURIComponent(first.body.nextCursor)}`,
      )
      .expect(200);

    const ids = [first.body.items[0].id, second.body.items[0].id];
    expect(new Set(ids).size).toBe(2);
  });

  it('теги и сортировка по цене: фильтр, порядок, свой курсор и legacy-совместимость', async () => {
    const byTag = await request(server)
      .get(`/api/products?category=${parentSlug}&tags=ЛИМИТ&limit=48`)
      .expect(200);
    expect(byTag.body.items.map((item: { slug: string }) => item.slug)).toEqual(['pled-a']);
    expect(byTag.body.items[0]).toMatchObject({
      tags: ['уют', 'лимит'],
      leadTimeDays: null,
      category: { slug: childSlug },
    });

    const asc = await request(server)
      .get(`/api/products?category=${parentSlug}&sort=price_asc&limit=48`)
      .expect(200);
    expect(asc.body.items.map((item: { slug: string }) => item.slug)).toEqual([
      'pled-c',
      'pled-a',
      'pled-b',
    ]);

    const desc = await request(server)
      .get(`/api/products?category=${parentSlug}&sort=price_desc&limit=48`)
      .expect(200);
    expect(desc.body.items.map((item: { slug: string }) => item.slug)).toEqual([
      'pled-b',
      'pled-a',
      'pled-c',
    ]);

    const firstByPrice = await request(server)
      .get(`/api/products?category=${parentSlug}&sort=price_asc&limit=2`)
      .expect(200);
    expect(firstByPrice.body.items.map((item: { slug: string }) => item.slug)).toEqual([
      'pled-c',
      'pled-a',
    ]);

    const secondByPrice = await request(server)
      .get(
        `/api/products?category=${parentSlug}&sort=price_asc&limit=2&cursor=${encodeURIComponent(firstByPrice.body.nextCursor)}`,
      )
      .expect(200);
    expect(secondByPrice.body.items.map((item: { slug: string }) => item.slug)).toEqual(['pled-b']);

    const mismatch = await request(server)
      .get(
        `/api/products?category=${parentSlug}&sort=price_desc&limit=2&cursor=${encodeURIComponent(firstByPrice.body.nextCursor)}`,
      )
      .expect(422);
    expect(mismatch.body.code).toBe('INVALID_CURSOR');

    // Legacy-курсор `publishedAt|id` продолжает листать «свежие» без ошибки.
    const fresh = await request(server)
      .get(`/api/products?category=${parentSlug}&limit=1`)
      .expect(200);
    const legacy = Buffer.from(
      `${fresh.body.items[0].publishedAt}|${fresh.body.items[0].id}`,
      'utf8',
    ).toString('base64url');
    const legacyNext = await request(server)
      .get(`/api/products?category=${parentSlug}&limit=1&cursor=${encodeURIComponent(legacy)}`)
      .expect(200);
    expect(legacyNext.body.items[0].id).not.toBe(fresh.body.items[0].id);
  });

  it('чужой товар — 404, покупатель без роли — 403', async () => {
    const foreign = await seller2
      .patch(`/api/seller/products/${productIds['pled-a']}`)
      .send({ title: 'Чужое редактирование' })
      .expect(404);
    expect(foreign.body.code).toBe('PRODUCT_NOT_FOUND');

    const forbidden = await buyer
      .post('/api/seller/products')
      .send(productBody('pled-buyer', 100_000, 1))
      .expect(403);
    expect(forbidden.body.code).toBe('ROLE_REQUIRED');

    const own = await seller2.get('/api/seller/products').expect(200);
    expect(own.body.map((item: { slug: string }) => item.slug)).toEqual(['pled-a']);
  });

  it('ответ продавца отдаёт imageMediaIds, а внешние ссылки заменяются отдельно', async () => {
    const updated = await seller1
      .patch(`/api/seller/products/${productIds['pled-a']}`)
      .send({ imageUrls: ['https://example.com/photo.png'] })
      .expect(200);
    expect(updated.body.imageMediaIds).toEqual([]);
    expect(updated.body.imageUrls).toEqual(['https://example.com/photo.png']);

    const mine = await seller1.get('/api/seller/products').expect(200);
    const listed = mine.body.find((item: { id: string }) => item.id === productIds['pled-a']);
    expect(listed.imageMediaIds).toEqual([]);
  });

  it('остаток управляет выдачей «в наличии», безлимит разрешён без резервов', async () => {
    const mine = await seller1.get('/api/seller/products').expect(200);
    const product = (mine.body as Array<{ id: string; slug: string; variants: Array<{ id: string }> }>).find(
      (item) => item.slug === 'pled-a',
    );
    const [firstVariant, secondVariant] = product?.variants ?? [];
    expect(firstVariant?.id).toBeTruthy();

    await seller1
      .patch(`/api/seller/products/${product?.id}/variants/${firstVariant?.id}/stock`)
      .send({ stockQty: 0 })
      .expect(200);
    await seller1
      .patch(`/api/seller/products/${product?.id}/variants/${secondVariant?.id}/stock`)
      .send({ stockQty: 0, note: 'распродано' })
      .expect(200);

    const soldOut = await request(server)
      .get(`/api/products?category=${parentSlug}&inStock=true&limit=48`)
      .expect(200);
    expect(soldOut.body.items.map((item: { slug: string }) => item.slug)).toEqual(['pled-c']);

    const unlimited = await seller1
      .patch(`/api/seller/products/${product?.id}/variants/${firstVariant?.id}/stock`)
      .send({ stockQty: null, note: 'под заказ' })
      .expect(200);
    expect(unlimited.body.stockQty).toBeNull();

    const back = await request(server)
      .get(`/api/products?category=${parentSlug}&inStock=true&limit=48`)
      .expect(200);
    expect(back.body.items.map((item: { slug: string }) => item.slug).sort()).toEqual([
      'pled-a',
      'pled-c',
    ]);

    const movements = await prisma.stockMovement.count({
      where: { variantId: firstVariant?.id, reason: 'MANUAL_ADJUSTMENT' },
    });
    expect(movements).toBe(2);
  });

  it('валидация: плохой slug и неизвестная категория — 422', async () => {
    const badSlug = await seller1
      .post('/api/seller/products')
      .send({ ...productBody('pled-a', 1_000, 1), slug: 'плед' })
      .expect(422);
    expect(badSlug.body.code).toBe('VALIDATION_ERROR');

    const badCategory = await seller1
      .post('/api/seller/products')
      .send({
        ...productBody('pled-x', 1_000, 1),
        categoryId: '0199a0b1-c2d3-7456-8899-aabbccddeeff',
      })
      .expect(422);
    expect(badCategory.body.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('скрытая мастерская исчезает из листинга и карточки', async () => {
    await prisma.shop.update({ where: { id: shop1.id }, data: { isHidden: true } });
    try {
      const listing = await request(server)
        .get(`/api/products?category=${parentSlug}&limit=48`)
        .expect(200);
      expect(listing.body.items.map((item: { slug: string }) => item.slug)).not.toContain('pled-a');

      const card = await request(server)
        .get(`/api/shops/${shop1.slug}/products/pled-a`)
        .expect(404);
      expect(card.body.code).toBe('SHOP_NOT_FOUND');
    } finally {
      await prisma.shop.update({ where: { id: shop1.id }, data: { isHidden: false } });
    }
  });

  it('фильтр по мастерской отдаёт только её опубликованные товары', async () => {
    await seller2.post(`/api/seller/products/${productIds['pled-a-shop2']}/publish`).expect(201);

    const shop2List = await request(server)
      .get(`/api/products?shop=${shop2.slug}&limit=48`)
      .expect(200);
    expect(shop2List.body.items.map((item: { slug: string }) => item.slug)).toEqual(['pled-a']);
    expect(shop2List.body.items[0].shopSlug).toBe(shop2.slug);

    const shop1List = await request(server)
      .get(`/api/products?shop=${shop1.slug}&limit=48`)
      .expect(200);
    expect(shop1List.body.items.map((item: { slug: string }) => item.slug).sort()).toEqual([
      'pled-a',
      'pled-b',
      'pled-c',
    ]);

    const unknown = await request(server).get('/api/products?shop=no-such-shop').expect(404);
    expect(unknown.body.code).toBe('SHOP_NOT_FOUND');
  });
});
