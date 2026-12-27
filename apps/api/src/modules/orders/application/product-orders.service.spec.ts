import { describe, expect, it, vi } from 'vitest';
import type { OrderRepository } from '../domain/order.repository.js';
import { ProductOrdersService } from './product-orders.service.js';

function makeService(hasOrdersForProduct: (productId: string) => Promise<boolean>) {
  const repository = { hasOrdersForProduct: vi.fn(hasOrdersForProduct) } as unknown as OrderRepository;
  return { service: new ProductOrdersService(repository), repository };
}

describe('ProductOrdersService', () => {
  it('пробрасывает вопрос о заказах товара в репозиторий', async () => {
    const { service, repository } = makeService(async () => true);

    await expect(service.hasOrders('p1')).resolves.toBe(true);
    expect(repository.hasOrdersForProduct).toHaveBeenCalledWith('p1');
  });

  it('товар без заказов — false', async () => {
    const { service } = makeService(async () => false);

    await expect(service.hasOrders('p2')).resolves.toBe(false);
  });
});
