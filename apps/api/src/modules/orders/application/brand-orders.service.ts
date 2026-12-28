import { Injectable } from '@nestjs/common';
import {
  BrandOrdersPort,
  type BrandOrderStats,
} from '../../../shared/kernel/orders/brand-orders.port.js';
import { OrderRepository } from '../domain/order.repository.js';

/**
 * Адаптер kernel-порта `BrandOrdersPort` (этап 3.2): `shops` получает сводку заказов
 * бренда для Brand 360, не читая схему `orders` и не импортируя модуль (иначе цикл).
 */
@Injectable()
export class BrandOrdersService extends BrandOrdersPort {
  constructor(private readonly orders: OrderRepository) {
    super();
  }

  async orderStats(shopId: string): Promise<BrandOrderStats> {
    const orders = await this.orders.listByShop(shopId);
    let paid = 0;
    let gmvMinor = 0;
    let lastOrderAt: Date | null = null;
    for (const order of orders) {
      if (order.paidAt !== null) {
        paid += 1;
        gmvMinor += order.totalMinor;
      }
      if (lastOrderAt === null || order.createdAt.getTime() > lastOrderAt.getTime()) {
        lastOrderAt = order.createdAt;
      }
    }
    return { total: orders.length, paid, gmvMinor, lastOrderAt };
  }
}
