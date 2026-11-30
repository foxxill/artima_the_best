import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { OrderRepository } from '../domain/order.repository.js';
import { OrderMaintenanceWorker } from './order-maintenance.worker.js';

const config = {
  ORDER_MAINTENANCE_WORKER_ENABLED: true,
  CHECKOUT_RETENTION_DAYS: 30,
} as unknown as AppConfig;

function build() {
  const repository = {
    deleteOrphanCheckoutsBefore: vi.fn().mockResolvedValue(4),
  } as unknown as OrderRepository;
  return { worker: new OrderMaintenanceWorker(repository, config), repository };
}

describe('OrderMaintenanceWorker', () => {
  it('удаляет осиротевшие checkout', async () => {
    const { worker, repository } = build();

    await expect(worker.runOnce()).resolves.toBe(4);
    expect(repository.deleteOrphanCheckoutsBefore).toHaveBeenCalledTimes(1);
  });

  it('не роняет воркер при ошибке БД', async () => {
    const { worker, repository } = build();
    vi.mocked(repository.deleteOrphanCheckoutsBefore).mockRejectedValueOnce(new Error('db down'));

    await expect(worker.runOnce()).resolves.toBe(0);
  });
});
