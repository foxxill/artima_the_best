import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { SystemStateService } from './system-state.service.js';
import { PlatformMaintenanceWorker } from './platform-maintenance.worker.js';

function build(syncMaintenance = vi.fn(async () => ({ started: false, ended: false, cleaned: 2 }))) {
  const config = { PLATFORM_WORKER_ENABLED: false } as unknown as AppConfig;
  const worker = new PlatformMaintenanceWorker(
    { syncMaintenance } as unknown as SystemStateService,
    config,
  );
  return { worker, syncMaintenance };
}

describe('PlatformMaintenanceWorker', () => {
  it('тик синхронизирует состояние и возвращает число удалённых окон', async () => {
    const { worker, syncMaintenance } = build();

    expect(await worker.runOnce()).toBe(2);
    expect(syncMaintenance).toHaveBeenCalledWith(expect.any(Date));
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
