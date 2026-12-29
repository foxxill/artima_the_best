import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type {
  AddCartItemData,
  CartAvailabilityPatch,
  CartItemRecord,
  CartOwner,
  CartPricePatch,
  CartRecord,
  MergeCartItem,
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
  priceMinorAdded: number;
  coverUrlSnapshot: string | null;
  isAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface GuestCartItemRow extends Omit<CartItemRow, 'cartId'> {
  guestCartId: string;
}

@Injectable()
export class PrismaCartRepository extends CartRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByOwner(owner: CartOwner): Promise<CartRecord | null> {
    if (owner.kind === 'user') {
      const row = await this.prisma.cart.findUnique({
        where: { userId: owner.userId },
        include: { items: { orderBy: { createdAt: 'asc' } } },
      });
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        owner,
        currency: row.currency,
        items: row.items.map((item) => toCartItem(item, row.id)),
      };
    }

    const row = await this.prisma.guestCart.findUnique({
      where: { tokenHash: owner.tokenHash },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    if (!row) {
      return null;
    }
    // Просроченная гостевая корзина удаляется лениво: отдельного воркера нет.
    if (row.expiresAt.getTime() <= Date.now()) {
      await this.prisma.guestCart.deleteMany({ where: { id: row.id } });
      return null;
    }
    return {
      id: row.id,
      owner: { kind: 'guest', tokenHash: row.tokenHash, expiresAt: row.expiresAt },
      currency: row.currency,
      items: row.items.map((item) => toGuestCartItem(item)),
    };
  }

  async addItem(owner: CartOwner, item: AddCartItemData): Promise<void> {
    if (owner.kind === 'user') {
      await this.addUserItem(owner.userId, item);
      return;
    }
    await this.addGuestItem(owner, item);
  }

  async updateQty(owner: CartOwner, itemId: string, qty: number): Promise<boolean> {
    const result =
      owner.kind === 'user'
        ? await this.prisma.cartItem.updateMany({
            where: { id: itemId, cart: { userId: owner.userId } },
            data: { qty },
          })
        : await this.prisma.guestCartItem.updateMany({
            where: { id: itemId, guestCart: { tokenHash: owner.tokenHash } },
            data: { qty },
          });
    return result.count > 0;
  }

  async removeItem(owner: CartOwner, itemId: string): Promise<boolean> {
    const result =
      owner.kind === 'user'
        ? await this.prisma.cartItem.deleteMany({
            where: { id: itemId, cart: { userId: owner.userId } },
          })
        : await this.prisma.guestCartItem.deleteMany({
            where: { id: itemId, guestCart: { tokenHash: owner.tokenHash } },
          });
    return result.count > 0;
  }

  async clear(owner: CartOwner): Promise<void> {
    if (owner.kind === 'user') {
      await this.prisma.cartItem.deleteMany({ where: { cart: { userId: owner.userId } } });
      return;
    }
    await this.prisma.guestCartItem.deleteMany({
      where: { guestCart: { tokenHash: owner.tokenHash } },
    });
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

  async removeItemsForOwner(owner: CartOwner, itemIds: readonly string[]): Promise<number> {
    if (itemIds.length === 0) {
      return 0;
    }
    if (owner.kind === 'user') {
      return this.removeItems(owner.userId, itemIds);
    }
    const result = await this.prisma.guestCartItem.deleteMany({
      where: { id: { in: [...itemIds] }, guestCart: { tokenHash: owner.tokenHash } },
    });
    return result.count;
  }

  async updateAvailability(
    owner: CartOwner,
    patches: readonly CartAvailabilityPatch[],
  ): Promise<void> {
    if (patches.length === 0) {
      return;
    }
    await this.prisma.$transaction(
      patches.map((patch) =>
        owner.kind === 'user'
          ? this.prisma.cartItem.updateMany({
              where: { id: patch.itemId, cart: { userId: owner.userId } },
              data: { isAvailable: patch.isAvailable },
            })
          : this.prisma.guestCartItem.updateMany({
              where: { id: patch.itemId, guestCart: { tokenHash: owner.tokenHash } },
              data: { isAvailable: patch.isAvailable },
            }),
      ),
    );
  }

  async updatePriceSnapshots(owner: CartOwner, patches: readonly CartPricePatch[]): Promise<void> {
    if (patches.length === 0) {
      return;
    }
    await this.prisma.$transaction(
      patches.map((patch) =>
        owner.kind === 'user'
          ? this.prisma.cartItem.updateMany({
              where: { id: patch.itemId, cart: { userId: owner.userId } },
              data: { priceMinorSnapshot: patch.priceMinorSnapshot },
            })
          : this.prisma.guestCartItem.updateMany({
              where: { id: patch.itemId, guestCart: { tokenHash: owner.tokenHash } },
              data: { priceMinorSnapshot: patch.priceMinorSnapshot },
            }),
      ),
    );
  }

  async confirmPrices(owner: CartOwner, itemIds: readonly string[] | null): Promise<number> {
    const cart = await this.findByOwner(owner);
    if (!cart) {
      return 0;
    }
    const targets = cart.items.filter(
      (item) =>
        item.priceMinorAdded !== item.priceMinorSnapshot &&
        (itemIds === null || itemIds.includes(item.id)),
    );
    if (targets.length === 0) {
      return 0;
    }
    await this.prisma.$transaction(
      targets.map((item) =>
        owner.kind === 'user'
          ? this.prisma.cartItem.updateMany({
              where: { id: item.id, cart: { userId: owner.userId } },
              data: { priceMinorAdded: item.priceMinorSnapshot },
            })
          : this.prisma.guestCartItem.updateMany({
              where: { id: item.id, guestCart: { tokenHash: owner.tokenHash } },
              data: { priceMinorAdded: item.priceMinorSnapshot },
            }),
      ),
    );
    return targets.length;
  }

  async mergeGuestIntoUser(
    userId: string,
    guestTokenHash: string,
    plan: readonly MergeCartItem[],
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const guest = await tx.guestCart.findUnique({
        where: { tokenHash: guestTokenHash },
        select: { id: true },
      });
      if (!guest) {
        return 0;
      }

      const cart = await tx.cart.upsert({
        where: { userId },
        create: { userId },
        update: {},
        select: { id: true },
      });
      // Сериализуем слияние с параллельными добавлениями того же пользователя.
      await tx.$queryRaw`SELECT "id" FROM "cart"."Cart" WHERE "id" = ${cart.id} FOR UPDATE`;

      let merged = 0;
      for (const entry of plan) {
        const existing = await tx.cartItem.findUnique({
          where: { cartId_variantId: { cartId: cart.id, variantId: entry.item.variantId } },
          select: { qty: true },
        });
        // Дубли суммируются в пределах остатка (`CRT-05`).
        const qty = Math.min((existing?.qty ?? 0) + entry.item.qty, entry.maxQty);
        if (qty < 1) {
          continue;
        }
        await tx.cartItem.upsert({
          where: { cartId_variantId: { cartId: cart.id, variantId: entry.item.variantId } },
          create: {
            cartId: cart.id,
            productId: entry.item.productId,
            variantId: entry.item.variantId,
            shopId: entry.item.shopId,
            qty,
            titleSnapshot: entry.item.titleSnapshot,
            variantTitleSnapshot: entry.item.variantTitleSnapshot,
            priceMinorSnapshot: entry.item.priceMinorSnapshot,
            priceMinorAdded: entry.item.priceMinorAdded,
            coverUrlSnapshot: entry.item.coverUrlSnapshot,
            isAvailable: true,
          },
          update: {
            qty,
            titleSnapshot: entry.item.titleSnapshot,
            variantTitleSnapshot: entry.item.variantTitleSnapshot,
            priceMinorSnapshot: entry.item.priceMinorSnapshot,
            coverUrlSnapshot: entry.item.coverUrlSnapshot,
            isAvailable: true,
          },
        });
        merged += 1;
      }

      await tx.guestCart.delete({ where: { id: guest.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
      return merged;
    });
  }

  private async addUserItem(userId: string, item: AddCartItemData): Promise<void> {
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
          priceMinorAdded: item.priceMinorAdded,
          coverUrlSnapshot: item.coverUrlSnapshot,
          isAvailable: true,
        },
        update: {
          qty,
          titleSnapshot: item.titleSnapshot,
          variantTitleSnapshot: item.variantTitleSnapshot,
          priceMinorSnapshot: item.priceMinorSnapshot,
          priceMinorAdded: item.priceMinorAdded,
          coverUrlSnapshot: item.coverUrlSnapshot,
          isAvailable: true,
        },
      });

      await tx.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
    });
  }

  private async addGuestItem(
    owner: Extract<CartOwner, { kind: 'guest' }>,
    item: AddCartItemData,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const cart = await tx.guestCart.upsert({
        where: { tokenHash: owner.tokenHash },
        create: { tokenHash: owner.tokenHash, expiresAt: owner.expiresAt },
        update: { expiresAt: owner.expiresAt },
        select: { id: true },
      });

      await tx.$queryRaw`SELECT "id" FROM "cart"."GuestCart" WHERE "id" = ${cart.id} FOR UPDATE`;

      const existing = await tx.guestCartItem.findUnique({
        where: { guestCartId_variantId: { guestCartId: cart.id, variantId: item.variantId } },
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

      await tx.guestCartItem.upsert({
        where: { guestCartId_variantId: { guestCartId: cart.id, variantId: item.variantId } },
        create: {
          guestCartId: cart.id,
          productId: item.productId,
          variantId: item.variantId,
          shopId: item.shopId,
          qty: item.qty,
          titleSnapshot: item.titleSnapshot,
          variantTitleSnapshot: item.variantTitleSnapshot,
          priceMinorSnapshot: item.priceMinorSnapshot,
          priceMinorAdded: item.priceMinorAdded,
          coverUrlSnapshot: item.coverUrlSnapshot,
          isAvailable: true,
        },
        update: {
          qty,
          titleSnapshot: item.titleSnapshot,
          variantTitleSnapshot: item.variantTitleSnapshot,
          priceMinorSnapshot: item.priceMinorSnapshot,
          priceMinorAdded: item.priceMinorAdded,
          coverUrlSnapshot: item.coverUrlSnapshot,
          isAvailable: true,
        },
      });

      await tx.guestCart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
    });
  }
}

function toCartItem(row: CartItemRow, cartId: string): CartItemRecord {
  return {
    id: row.id,
    cartId,
    productId: row.productId,
    variantId: row.variantId,
    shopId: row.shopId,
    qty: row.qty,
    titleSnapshot: row.titleSnapshot,
    variantTitleSnapshot: row.variantTitleSnapshot,
    priceMinorSnapshot: row.priceMinorSnapshot,
    priceMinorAdded: row.priceMinorAdded,
    coverUrlSnapshot: row.coverUrlSnapshot,
    isAvailable: row.isAvailable,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toGuestCartItem(row: GuestCartItemRow): CartItemRecord {
  return toCartItem({ ...row, cartId: row.guestCartId }, row.guestCartId);
}
