import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type {
  AddCartItemData,
  CartAvailabilityPatch,
  CartItemRecord,
  CartRecord,
} from '../domain/cart.entity.js';
import { MAX_CART_ITEM_QTY } from '../domain/cart.entity.js';
import { CartRepository } from '../domain/cart.repository.js';

interface CartItemRow {
  id: string;
  cartId: string;
  productId: string;
  variantId: string;
  shopId: string;
  qty: number;
  titleSnapshot: string;
  variantTitleSnapshot: string;
  priceMinorSnapshot: number;
  coverUrlSnapshot: string | null;
  isAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PrismaCartRepository extends CartRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByUserId(userId: string): Promise<CartRecord | null> {
    const row = await this.prisma.cart.findUnique({
      where: { userId },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      userId: row.userId,
      currency: row.currency,
      items: row.items.map(toCartItem),
    };
  }

  async addItem(userId: string, item: AddCartItemData): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const cart = await tx.cart.upsert({
        where: { userId },
        create: { userId },
        update: {},
        select: { id: true },
      });

      // Сериализуем добавления одного пользователя: иначе два запроса прочитают
      // одинаковый qty и один из них потеряет единицу.
      await tx.$queryRaw`SELECT "id" FROM "cart"."Cart" WHERE "id" = ${cart.id} FOR UPDATE`;

      const existing = await tx.cartItem.findUnique({
        where: { cartId_variantId: { cartId: cart.id, variantId: item.variantId } },
        select: { qty: true },
      });
      const qty = (existing?.qty ?? 0) + item.qty;
      if (qty > MAX_CART_ITEM_QTY) {
        throw DomainError.validation(
          'INVALID_QTY',
          `Количество: 1–${MAX_CART_ITEM_QTY}`,
          { variantId: item.variantId },
        );
      }

      await tx.cartItem.upsert({
        where: { cartId_variantId: { cartId: cart.id, variantId: item.variantId } },
        create: {
          cartId: cart.id,
          productId: item.productId,
          variantId: item.variantId,
          shopId: item.shopId,
          qty: item.qty,
          titleSnapshot: item.titleSnapshot,
          variantTitleSnapshot: item.variantTitleSnapshot,
          priceMinorSnapshot: item.priceMinorSnapshot,
          coverUrlSnapshot: item.coverUrlSnapshot,
          isAvailable: true,
        },
        update: {
          qty,
          titleSnapshot: item.titleSnapshot,
          variantTitleSnapshot: item.variantTitleSnapshot,
          priceMinorSnapshot: item.priceMinorSnapshot,
          coverUrlSnapshot: item.coverUrlSnapshot,
          isAvailable: true,
        },
      });

      await tx.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
    });
  }

  async updateQty(userId: string, itemId: string, qty: number): Promise<boolean> {
    const result = await this.prisma.cartItem.updateMany({
      where: { id: itemId, cart: { userId } },
      data: { qty },
    });
    return result.count > 0;
  }

  async removeItem(userId: string, itemId: string): Promise<boolean> {
    const result = await this.prisma.cartItem.deleteMany({
      where: { id: itemId, cart: { userId } },
    });
    return result.count > 0;
  }

  async clear(userId: string): Promise<void> {
    await this.prisma.cartItem.deleteMany({ where: { cart: { userId } } });
  }

  async removeItems(userId: string, itemIds: readonly string[]): Promise<number> {
    if (itemIds.length === 0) {
      return 0;
    }
    const result = await this.prisma.cartItem.deleteMany({
      where: { id: { in: [...itemIds] }, cart: { userId } },
    });
    return result.count;
  }

  async updateAvailability(
    userId: string,
    patches: readonly CartAvailabilityPatch[],
  ): Promise<void> {
    if (patches.length === 0) {
      return;
    }

    await this.prisma.$transaction(
      patches.map((patch) =>
        this.prisma.cartItem.updateMany({
          where: { id: patch.itemId, cart: { userId } },
          data: { isAvailable: patch.isAvailable },
        }),
      ),
    );
  }
}

function toCartItem(row: CartItemRow): CartItemRecord {
  return {
    id: row.id,
    cartId: row.cartId,
    productId: row.productId,
    variantId: row.variantId,
    shopId: row.shopId,
    qty: row.qty,
    titleSnapshot: row.titleSnapshot,
    variantTitleSnapshot: row.variantTitleSnapshot,
    priceMinorSnapshot: row.priceMinorSnapshot,
    coverUrlSnapshot: row.coverUrlSnapshot,
    isAvailable: row.isAvailable,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}