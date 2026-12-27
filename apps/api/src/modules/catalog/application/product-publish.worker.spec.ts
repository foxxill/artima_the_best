import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { SellerCatalogService } from './seller-catalog.service.js';
import { ProductPublishWorker } from './product-publish.worker.js';

function build(publishScheduled = vi.fn(async () => ['p1'])) {
  const config = { PRODUCT_PUBLISH_WORKER_ENABLED: false } as unknown as AppConfig;
  const worker = new ProductPublishWorker(
    { publishScheduled } as unknown as SellerCatalogService,
    config,
  );
  return { worker, publishScheduled };
}

describe('ProductPublishWorker', () => {
  it('тик публикует по расписанию и возвращает количество', async () => {
    const { worker, publishScheduled } = build();

    expect(await worker.runOnce()).toBe(1);
    expect(publishScheduled).toHaveBeenCalledWith(expect.any(Date), 50);
  });

  it('ошибка сервиса не роняет тик', async () => {
    const { worker } = build(
      vi.fn(async () => {
        throw new Error('db down');
      }),
    );

    expect(await worker.runOnce()).toBe(0);
  });

  it('без флага таймер не запускается', () => {
    const { worker } = build();

    worker.onModuleInit();
    expect((worker as unknown as { timer: unknown }).timer).toBeNull();
    worker.onModuleDestroy();
  });
});
