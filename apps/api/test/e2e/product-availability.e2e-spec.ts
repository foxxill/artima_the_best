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
const rootSlug = `e2e-avail-root-${runId}`;
const shopSlug = `e2e-avail-shop-${runId}`;
const brandEmail = `e2e-avail-brand-${runId}@example.com`;
const buyerEmail = `e2e-avail-buyer-${runId}@example.com`;
const DAY_MS = 24 * 60 * 60 * 1000;

type Agent = ReturnType<typeof request.agent>;

interface SellerProductBody {
  readonly id: string;
  readonly slug: string;
  readonly status: string;
  readonly availabilityMode: string;
  readonly productionDaysMin: number | null;
  readonly productionDaysMax: number | null;
  readonly preorderShipDate: string | null;
  readonly editionSize: number | null;
  readonly editionNumber: number | null;
  readonly variants: readonly { readonly id: string }[];
}

interface CardBody {
  readonly availability: {
    readonly mode: string;
    readonly canBuyNow: boolean;
    readonly shipDate: string | null;
    readonly stockLeft: number | null;
    readonly editionLeft: number | null;
    readonly label: string;
    readonly badge: string | null;
  };
}

interface ErrorBody {
  readonly code: string;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let buyer: Agent;
let shopId = '';
let rootId = '';
const accountIds: string[] = [];

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    categoryId: rootId,
    title: `Товар наличия ${runId}`,
    description: 'Описание товара для проверки режимов наличия и сроков.',
    materials: [],
    tags: [],
    imageUrls: [],
    variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: 2 }],
    ...overrides,
  };
}

async function sellerCreate(overrides: Record<string, unknown> = {}): Promise<SellerProductBody> {
  const response = await brand.post('/api/seller/products').send(payload(overrides)).expect(201);
  return response.body as SellerProductBody;
}

async function publish(productId: string): Promise<void> {
  await brand.post(`/api/seller/products/${productId}/publish`).expect(201);
}

async function card(slug: string): Promise<CardBody> {
  const response = await request(server)
    .get(`/api/shops/${shopSlug}/products/${slug}`)
    .expect(200);
  return response.body as CardBody;
}

describe('Этап 2.1 программы: режимы наличия и сроки', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E наличие', path: `/${rootSlug}/`, depth: 0 },
    });
    rootId = root.id;

    brand = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    accountIds.push(brandSession.userId);
    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская наличия', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);

    buyer = request.agent(server);
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(buyerSession.userId);
  });

  afterAll(async () => {
    const products = await prisma.product.findMany({ where: { shopId }, select: { id: true } });
    const productIds = products.map((product) => product.id);
    const variants = await prisma.productVariant.findMany({
      where: { productId: { in: productIds } },
      select: { id: true },
    });
    const variantIds = variants.map((variant) => variant.id);
    if (variantIds.length > 0) {
      await prisma.cartItem.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.stockReservation.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.stockMovement.deleteMany({ where: { variantId: { in: variantIds } } });
    }
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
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
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.searchCategory.deleteMany({ where: { slug: rootSlug } });
    await prisma.category.deleteMany({ where: { id: rootId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('несовместимые поля режима и неполный срок изготовления отклоняются', async () => {
    const stockWithDays = await brand
      .post('/api/seller/products')
      .send(
        payload({
          title: `В наличии со сроком ${runId}`,
          availabilityMode: 'IN_STOCK',
          productionDaysMin: 3,
          productionDaysMax: 5,
        }),
      )
      .expect(422);
    expect((stockWithDays.body as ErrorBody).code).toBe('AVAILABILITY_INVALID');

    const mtoWithoutDays = await brand
      .post('/api/seller/products')
      .send(payload({ title: `Под заказ без срока ${runId}`, availabilityMode: 'MADE_TO_ORDER' }))
      .expect(422);
    expect((mtoWithoutDays.body as ErrorBody).code).toBe('AVAILABILITY_INCOMPLETE');

    const oneOfTwo = await brand
      .post('/api/seller/products')
      .send(
        payload({
          title: `Единственный с остатком 2 ${runId}`,
          availabilityMode: 'ONE_OF_A_KIND',
          variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: 2 }],
        }),
      )
      .expect(422);
    expect((oneOfTwo.body as ErrorBody).code).toBe('INVALID_QTY');
  });

  it('MADE_TO_ORDER публикуется и отдаёт срок в карточке', async () => {
    const created = await sellerCreate({
      title: `Под заказ ${runId}`,
      availabilityMode: 'MADE_TO_ORDER',
      productionDaysMin: 5,
      productionDaysMax: 7,
      variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: null }],
    });
    expect(created.availabilityMode).toBe('MADE_TO_ORDER');
    expect(created.productionDaysMin).toBe(5);

    await publish(created.id);
    const view = await card(created.slug);
    expect(view.availability).toMatchObject({
      mode: 'MADE_TO_ORDER',
      canBuyNow: true,
      stockLeft: null,
      badge: 'под заказ',
      label: 'Под заказ · 5–7 дн.',
    });
    expect(view.availability.shipDate).not.toBeNull();
  });

  it('PREORDER: прошедшую дату не принимаем, будущую отдаём в карточке', async () => {
    const past = new Date(Date.now() - DAY_MS).toISOString();
    const rejected = await brand
      .post('/api/seller/products')
      .send(
        payload({
          title: `Предзаказ в прошлом ${runId}`,
          availabilityMode: 'PREORDER',
          preorderShipDate: past,
        }),
      )
      .expect(422);
    expect((rejected.body as ErrorBody).code).toBe('AVAILABILITY_INVALID');

    const future = new Date(Date.now() + 30 * DAY_MS).toISOString();
    const created = await sellerCreate({
      title: `Предзаказ ${runId}`,
      availabilityMode: 'PREORDER',
      preorderShipDate: future,
      variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: null }],
    });
    await publish(created.id);

    const view = await card(created.slug);
    expect(view.availability.canBuyNow).toBe(true);
    expect(view.availability.badge).toBe('предзаказ');
    expect(view.availability.label.startsWith('Предзаказ · отправка')).toBe(true);
    expect(view.availability.shipDate).toBe(future);
  });

  it('LIMITED_EDITION: номер не больше тиража, карточка показывает нумерацию', async () => {
    const invalid = await brand
      .post('/api/seller/products')
      .send(
        payload({
          title: `Тираж с лишним номером ${runId}`,
          availabilityMode: 'LIMITED_EDITION',
          editionSize: 5,
          editionNumber: 6,
        }),
      )
      .expect(422);
    expect((invalid.body as ErrorBody).code).toBe('EDITION_INVALID');

    const created = await sellerCreate({
      title: `Тираж ${runId}`,
      availabilityMode: 'LIMITED_EDITION',
      editionSize: 5,
      editionNumber: 2,
      variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: 3 }],
    });
    await publish(created.id);

    const view = await card(created.slug);
    expect(view.availability).toMatchObject({
      mode: 'LIMITED_EDITION',
      editionLeft: 3,
      badge: 'тираж',
      label: 'Тираж: 2 из 5',
    });
  });

  it('ONE_OF_A_KIND продаётся по одной штуке, корзина это проверяет', async () => {
    const created = await sellerCreate({
      title: `Единственный экземпляр ${runId}`,
      availabilityMode: 'ONE_OF_A_KIND',
      variants: [{ title: 'Основной', priceMinor: 300_000, stockQty: 1 }],
    });
    await publish(created.id);

    const view = await card(created.slug);
    expect(view.availability).toMatchObject({
      mode: 'ONE_OF_A_KIND',
      canBuyNow: true,
      badge: '1 из 1',
      label: 'Единственный экземпляр',
    });

    const variantId = created.variants[0]?.id as string;
    const tooMany = await buyer
      .post('/api/cart/items')
      .send({ variantId, qty: 2 })
      .expect(422);
    expect((tooMany.body as ErrorBody).code).toBe('INVALID_QTY');

    await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
  });

  it('распроданный IN_STOCK показывает «Нет в наличии» и не даёт купить', async () => {
    const created = await sellerCreate({
      title: `Распродан ${runId}`,
      variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: 0 }],
    });
    await publish(created.id);

    const view = await card(created.slug);
    expect(view.availability.canBuyNow).toBe(false);
    expect(view.availability.label).toBe('Нет в наличии');
    expect(view.availability.stockLeft).toBe(0);
  });

  it('CHECK в БД не пропускает поля чужого режима', async () => {
    const created = await sellerCreate({ title: `Проверка CHECK ${runId}` });

    await expect(
      prisma.product.update({
        where: { id: created.id },
        data: { availabilityMode: 'IN_STOCK', productionDaysMin: 3, productionDaysMax: 5 },
      }),
    ).rejects.toThrow();
  });

  it('устаревшая дата предзаказа останавливает повторную публикацию', async () => {
    const created = await sellerCreate({
      title: `Устаревший предзаказ ${runId}`,
      availabilityMode: 'PREORDER',
      preorderShipDate: new Date(Date.now() + 10 * DAY_MS).toISOString(),
      variants: [{ title: 'Основной', priceMinor: 200_000, stockQty: null }],
    });
    await publish(created.id);

    // Дата «прошла», пока товар был опубликован: CHECK её пропускает, домен — нет.
    await prisma.product.update({
      where: { id: created.id },
      data: { preorderShipDate: new Date(Date.now() - DAY_MS) },
    });
    await brand.post(`/api/seller/products/${created.id}/unpublish`).expect(201);

    const blocked = await brand.post(`/api/seller/products/${created.id}/publish`).expect(422);
    expect((blocked.body as ErrorBody).code).toBe('AVAILABILITY_INVALID');
  });
});

