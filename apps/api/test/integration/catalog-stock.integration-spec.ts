import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { CatalogService } from '../../src/modules/catalog/index.js';
import { StockRepository } from '../../src/modules/catalog/domain/stock.repository.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';

const runId = Date.now().toString(36);

let app: INestApplication;
let prisma: PrismaService;
let catalog: CatalogService;
let stock: StockRepository;

let categoryId = '';
const productIds: string[] = [];
const variantIds: string[] = [];
let counter = 0;

/** Позиции создаются напрямую через Prisma: проверяется настоящий SQL, а не моки. */
async function createVariant(stockQty: number | null): Promise<string> {
  counter += 1;
  const product = await prisma.product.create({
    data: {
      shopId: `it-shop-${runId}`,
      categoryId,
      slug: `it-product-${runId}-${counter}`,
      title: 'Интеграционный товар',
      description: 'Товар для проверки атомарного резерва',
      priceFromMinor: 100_000,
      status: 'DRAFT',
      variants: {
        create: [{ title: 'Основной', priceMinor: 100_000, stockQty, shopId: `it-shop-${runId}`, isDefault: true }],
      },
    },
    include: { variants: true },
  });

  const variantId = product.variants[0]?.id;
  if (!variantId) {
    throw new Error('Вариант не создан');
  }

  productIds.push(product.id);
  variantIds.push(variantId);
  return variantId;
}

function orderItem(orderId: string, qty: number, variantId: string) {
  return { variantId, orderId, orderItemId: `${orderId}-item`, qty };
}

async function variantState(variantId: string) {
  return prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
}

describe('stock: атомарный резерв и ограничения БД', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    catalog = app.get(CatalogService);
    stock = app.get(StockRepository, { strict: false });

    const category = await prisma.category.create({
      data: {
        slug: `it-category-${runId}`,
        name: 'Интеграция',
        path: `/it-category-${runId}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;
  });

  afterAll(async () => {
    await prisma.stockMovement.deleteMany({ where: { variantId: { in: variantIds } } });
    await prisma.stockReservation.deleteMany({ where: { variantId: { in: variantIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('гонка за последний экземпляр: один резерв успешен, второй — 409', async () => {
    const variantId = await createVariant(1);

    const results = await Promise.all([
      catalog.reserve([orderItem(`order-a-${runId}`, 1, variantId)]),
      catalog.reserve([orderItem(`order-b-${runId}`, 1, variantId)]),
    ]);

    const succeeded = results.filter((result) => result.ok);
    const failed = results.filter((result) => !result.ok);
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);

    const error = failed[0]?.ok === false ? failed[0].error : undefined;
    expect(error?.code).toBe('OUT_OF_STOCK');
    expect(error?.httpStatus).toBe(409);

    const state = await variantState(variantId);
    expect(state.reservedQty).toBe(1);
  });

  it('резерв больше остатка и нулевой остаток — 409 OUT_OF_STOCK', async () => {
    const variantId = await createVariant(2);

    const tooMany = await catalog.reserve([orderItem(`order-c-${runId}`, 3, variantId)]);
    expect(tooMany.ok).toBe(false);

    const empty = await createVariant(0);
    const emptyResult = await catalog.reserve([orderItem(`order-d-${runId}`, 1, empty)]);
    expect(emptyResult.ok).toBe(false);

    expect((await variantState(variantId)).reservedQty).toBe(0);
  });

  it('количество вне 1–10 отклоняется на уровне сервиса', async () => {
    const variantId = await createVariant(20);

    const result = await catalog.reserve([orderItem(`order-e-${runId}`, 11, variantId)]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_QTY');
      expect(result.error.httpStatus).toBe(422);
    }
    expect((await variantState(variantId)).reservedQty).toBe(0);
  });

  it('переключение в безлимит при активном резерве отклоняет БД', async () => {
    const variantId = await createVariant(2);
    const orderId = `order-f-${runId}`;
    const reserved = await catalog.reserve([orderItem(orderId, 1, variantId)]);
    expect(reserved.ok).toBe(true);

    // Прямая запись мимо сервиса: ограничение должно сработать в Postgres, а не в коде.
    await expect(
      prisma.productVariant.update({ where: { id: variantId }, data: { stockQty: null } }),
    ).rejects.toThrow(/ProductVariant_mto_no_reserve_chk/);

    await expect(
      stock.adjustStock(variantId, { stockQty: null, note: null }),
    ).rejects.toMatchObject({ code: 'MTO_WITH_ACTIVE_RESERVATIONS', httpStatus: 409 });
  });

  it('остаток ниже зарезервированного отклоняется', async () => {
    const variantId = await createVariant(5);
    const reserved = await catalog.reserve([orderItem(`order-g-${runId}`, 3, variantId)]);
    expect(reserved.ok).toBe(true);

    await expect(
      stock.adjustStock(variantId, { stockQty: 2, note: null }),
    ).rejects.toMatchObject({ code: 'STOCK_BELOW_RESERVED', httpStatus: 409 });
  });

  it('commit списывает остаток, пишет движение и идемпотентен', async () => {
    const variantId = await createVariant(3);
    const orderId = `order-h-${runId}`;
    expect((await catalog.reserve([orderItem(orderId, 2, variantId)])).ok).toBe(true);

    await catalog.commit(orderId);

    const state = await variantState(variantId);
    expect(state.stockQty).toBe(1);
    expect(state.reservedQty).toBe(0);

    const reservations = await prisma.stockReservation.findMany({ where: { orderId } });
    expect(reservations.map((row) => row.status)).toEqual(['COMMITTED']);

    const movements = await prisma.stockMovement.findMany({ where: { orderId } });
    expect(movements.map((row) => [row.reason, row.delta])).toEqual([['ORDER_PAID', -2]]);

    await catalog.commit(orderId);
    expect((await variantState(variantId)).stockQty).toBe(1);
    expect(await prisma.stockMovement.count({ where: { orderId } })).toBe(1);
  });

  it('release возвращает только reservedQty и не пишет движение', async () => {
    const variantId = await createVariant(5);
    const orderId = `order-i-${runId}`;
    expect((await catalog.reserve([orderItem(orderId, 2, variantId)])).ok).toBe(true);

    await catalog.release(orderId);

    const state = await variantState(variantId);
    expect(state.stockQty).toBe(5);
    expect(state.reservedQty).toBe(0);

    const reservations = await prisma.stockReservation.findMany({ where: { orderId } });
    expect(reservations.map((row) => row.status)).toEqual(['RELEASED']);
    expect(await prisma.stockMovement.count({ where: { orderId } })).toBe(0);

    await catalog.release(orderId);
    expect((await variantState(variantId)).reservedQty).toBe(0);
  });

  it('MTO не меняет reservedQty, но резерв и salesCount учитываются', async () => {
    const variantId = await createVariant(null);
    const orderId = `order-j-${runId}`;
    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { productId: true },
    });

    const result = await catalog.reserve([orderItem(orderId, 2, variantId)]);

    expect(result.ok).toBe(true);
    expect((await variantState(variantId)).reservedQty).toBe(0);
    expect(await prisma.stockReservation.count({ where: { orderId } })).toBe(1);

    await catalog.commit(orderId);

    expect(await prisma.stockMovement.count({ where: { orderId } })).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: variant.productId } })).salesCount).toBe(2);
    expect((await prisma.stockReservation.findMany({ where: { orderId } }))[0]?.status).toBe(
      'COMMITTED',
    );
  });

  it('резерв и release обновляют inStock в поисковой проекции', async () => {
    const variantId = await createVariant(1);
    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { productId: true },
    });
    await prisma.product.update({
      where: { id: variant.productId },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    await prisma.productSearchDoc.create({
      data: {
        productId: variant.productId,
        shopId: `it-shop-${runId}`,
        categoryPath: '/it/',
        title: 'Интеграционный товар',
        document: 'Интеграционный товар',
        priceFromMinor: 100_000,
        inStock: true,
        isPublished: true,
        isHidden: false,
        sourceHash: `it-${runId}`,
        publishedAt: new Date(),
      },
    });
    const orderId = `order-projection-${runId}`;

    const reserved = await catalog.reserve([orderItem(orderId, 1, variantId)]);
    expect(reserved.ok).toBe(true);
    if (reserved.ok) {
      await catalog.refreshSearch(reserved.value);
    }
    expect(
      (await prisma.productSearchDoc.findUniqueOrThrow({ where: { productId: variant.productId } }))
        .inStock,
    ).toBe(false);

    const releasedProductIds = await catalog.release(orderId);
    await catalog.refreshSearch(releasedProductIds);
    expect(
      (await prisma.productSearchDoc.findUniqueOrThrow({ where: { productId: variant.productId } }))
        .inStock,
    ).toBe(true);
  });

  it('restock возвращает остаток и уменьшает salesCount после отмены оплаченного заказа', async () => {
    const variantId = await createVariant(4);
    const orderId = `order-k-${runId}`;
    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { productId: true },
    });
    expect((await catalog.reserve([orderItem(orderId, 2, variantId)])).ok).toBe(true);
    await catalog.commit(orderId);
    expect((await variantState(variantId)).stockQty).toBe(2);

    await catalog.restock(orderId);

    const state = await variantState(variantId);
    expect(state.stockQty).toBe(4);
    expect(state.reservedQty).toBe(0);
    expect(
      (await prisma.product.findUniqueOrThrow({ where: { id: variant.productId } })).salesCount,
    ).toBe(0);
    expect(
      (await prisma.stockMovement.findMany({ where: { orderId } })).map((row) => [
        row.reason,
        row.delta,
      ]),
    ).toEqual([
      ['ORDER_PAID', -2],
      ['ORDER_CANCELLED', 2],
    ]);

    await catalog.restock(orderId);
    expect((await variantState(variantId)).stockQty).toBe(4);
  });

  it('TTL резерва берётся из checkout, а не из константы 30 минут', async () => {
    const variantId = await createVariant(2);
    const orderId = `order-ttl-${runId}`;
    const ttlMs = 45 * 60 * 1000;

    expect((await catalog.reserve([orderItem(orderId, 1, variantId)], undefined, ttlMs)).ok).toBe(
      true,
    );

    const reservation = await prisma.stockReservation.findFirstOrThrow({ where: { orderId } });
    const actualTtl = reservation.expiresAt.getTime() - reservation.createdAt.getTime();
    expect(actualTtl).toBeGreaterThanOrEqual(ttlMs - 5_000);
    expect(actualTtl).toBeLessThanOrEqual(ttlMs + 5_000);
  });

  it('просроченный резерв освобождается maintenance-циклом', async () => {
    const variantId = await createVariant(1);
    const orderId = `order-expired-${runId}`;

    expect((await catalog.reserve([orderItem(orderId, 1, variantId)], undefined, 1)).ok).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 10));

    const released = await catalog.releaseExpiredReservations(10);

    expect(released).toBeGreaterThanOrEqual(1);
    expect((await variantState(variantId)).reservedQty).toBe(0);
    expect(
      (await prisma.stockReservation.findFirstOrThrow({ where: { orderId } })).status,
    ).toBe('EXPIRED');
  });
});
