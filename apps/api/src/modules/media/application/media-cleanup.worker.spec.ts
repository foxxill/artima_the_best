import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { MediaService } from './media.service.js';
import { MediaCleanupWorker } from './media-cleanup.worker.js';

const config = {
  MEDIA_CLEANUP_WORKER_ENABLED: true,
  isMediaConfigured: true,
  MEDIA_CLEANUP_INTERVAL_MINUTES: 60,
  MEDIA_PENDING_RETENTION_MINUTES: 60,
  MEDIA_READY_ORPHAN_RETENTION_HOURS: 168,
} as unknown as AppConfig;

function build() {
  const media = {
    cleanupOrphans: vi.fn().mockResolvedValue({ pending: 2, ready: 1 }),
  } as unknown as MediaService;
  return { worker: new MediaCleanupWorker(media, config), media };
}

describe('MediaCleanupWorker', () => {
  it('чистит незавершённые и осиротевшие файлы', async () => {
    const { worker, media } = build();

    await expect(worker.runOnce()).resolves.toEqual({ pending: 2, ready: 1 });
    expect(media.cleanupOrphans).toHaveBeenCalledTimes(1);
  });

  it('не роняет воркер при ошибке хранилища', async () => {
    const { worker, media } = build();
    vi.mocked(media.cleanupOrphans).mockRejectedValueOnce(new Error('s3 down'));

    await expect(worker.runOnce()).resolves.toEqual({ pending: 0, ready: 0 });
  });
});
