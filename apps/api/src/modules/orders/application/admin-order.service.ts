import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { ShopsService } from '../../shops/index.js';
import { decodeOrderCursor, encodeOrderCursor } from '../domain/order-cursor.js';
import type { AdminOrderSummary, OrderDetails } from '../domain/order.entity.js';
import { OrderRepository } from '../domain/order.repository.js';
import type { AdminOrdersQuery } from './dto/admin-orders.dto.js';

/** Заказ в админском списке: краткая сводка + подпись и адрес бренда. */
export interface AdminOrderListItem extends AdminOrderSummary {
  readonly shopName: string | null;
  readonly shopSlug: string | null;
}

export interface AdminOrderList {
  readonly items: readonly AdminOrderListItem[];
  readonly nextCursor: string | null;
}

/**
 * Заказы площадки в админке (этап 6 «Демо v2»): только чтение.
 * Список с поиском по номеру, фильтрами и keyset-пагинацией; карточка — `OrderDetails`.
 * Email покупателя в `orders` не хранится: отдаём снимок контактов и `buyerUserId`.
 */
@Injectable()
export class AdminOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly shops: ShopsService,
  ) {}

  async list(query: AdminOrdersQuery): Promise<AdminOrderList> {
    const cursor = query.cursor ? decodeOrderCursor(query.cursor) : undefined;
    if (query.cursor && !cursor) {
      throw DomainError.validation('INVALID_CURSOR', 'Курсор недействителен');
    }

    const page = await this.orders.listForAdmin({
      ...(query.q ? { q: query.q } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.shopId ? { shopId: query.shopId } : {}),
      ...(query.buyerUserId ? { buyerUserId: query.buyerUserId } : {}),
      ...(cursor ? { cursor } : {}),
      limit: query.limit,
    });

    const shopIds = [...new Set(page.items.map((item) => item.shopId))];
    const shops = shopIds.length > 0 ? await this.shops.getShopsByIds(shopIds) : [];
    const byId = new Map(shops.map((shop) => [shop.id, shop]));

    return {
      items: page.items.map((item) => {
        const shop = byId.get(item.shopId);
        return {
          ...item,
          shopName: shop?.name ?? null,
          shopSlug: shop?.slug ?? null,
        };
      }),
      nextCursor: page.nextCursor ? encodeOrderCursor(page.nextCursor) : null,
    };
  }

  async get(id: string): Promise<OrderDetails> {
    const order = await this.orders.findById(id);
    if (!order) {
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
    }
    return order;
  }
}