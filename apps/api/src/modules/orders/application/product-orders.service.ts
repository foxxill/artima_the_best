import { Injectable } from '@nestjs/common';
import { ProductOrdersPort } from '../../../shared/kernel/orders/product-orders.port.js';
import { OrderRepository } from '../domain/order.repository.js';

/**
 * Адаптер kernel-порта `ProductOrdersPort` (этап 2.5): `catalog` спрашивает, есть ли
 * у товара заказы, не читая схему `orders` и не импортируя модуль (иначе цикл).
 */
@Injectable()
export class ProductOrdersService extends ProductOrdersPort {
  constructor(private readonly orders: OrderRepository) {
    super();
  }

  hasOrders(productId: string): Promise<boolean> {
    return this.orders.hasOrdersForProduct(productId);
  }
}
