import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { CartRepository } from '../../src/modules/cart/domain/cart.repository.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';

const runId = Date.now().toString(36);
const userId = `cart-integration-${runId}`;

let app: INestApplication;
let prisma: PrismaService;
let carts: CartRepository;

function itemData(qty: number, priceMinorSnapshot = 100_000) {
  return {
    productId: `product-${runId}`,
    variantId: `variant-${runId}`,
    shopId: `shop-${runId}`,
    qty,
    titleSnapshot: 'Плед',
    variantTitleSnapshot: 'Серый',
    priceMinorSnapshot,
    priceMinorAdded: priceMinorSnapshot,
    coverUrlSnapshot: null,
  };
}

describe('cart: ограничения БД и конкурентное добавление', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    carts = app.get(CartRepository);
  });

  afterAll(async () => {
    await prisma.cart.deleteMany({ where: { userId } });
    await app?.close();
  });

  it('CHECK не пропускает qty вне 1–10 и нулевую цену', async () => {
    const cart = await prisma.cart.create({ data: { userId } });

    await expect(
      prisma.cartItem.create({
        data: { ...itemData(0), cartId: cart.id },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.cartItem.create({
        data: { ...itemData(11), cartId: cart.id },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.cartItem.create({
        data: { ...itemData(1, 0), cartId: cart.id },
      }),
    ).rejects.toThrow();
  });

  it('десять параллельных добавлений дают ровно qty 10', async () => {
    const owner = { kind: 'user', userId } as const;
    await Promise.all(
      Array.from({ length: 10 }, () => carts.addItem(owner, itemData(1))),
    );

    const cart = await prisma.cart.findUniqueOrThrow({
      where: { userId },
      include: { items: true },
    });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.qty).toBe(10);
  });
});