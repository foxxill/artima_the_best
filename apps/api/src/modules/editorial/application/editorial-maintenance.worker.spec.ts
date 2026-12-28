import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { SelectionService } from './selection.service.js';
import { EditorialMaintenanceWorker } from './editorial-maintenance.worker.js';

function build(
  runMaintenance = vi.fn(async () => ({ expiredSelections: 1, hiddenItems: 2 })),
) {
  const config = { EDITORIAL_WORKER_ENABLED: false } as unknown as AppConfig;
  const worker = new EditorialMaintenanceWorker(
    { runMaintenance } as unknown as SelectionService,
    config,
  );
  return { worker, runMaintenance };
}

describe('EditorialMaintenanceWorker', () => {
  it('тик снимает метки и убирает товары из подборок', async () => {
    const { worker, runMaintenance } = build();

    expect(await worker.runOnce()).toBe(3);
    expect(runMaintenance).toHaveBeenCalledWith(expect.any(Date));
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
