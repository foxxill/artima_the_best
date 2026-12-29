import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { SearchRepository } from '../domain/search.repository.js';
import { SearchMaintenanceWorker } from './search-maintenance.worker.js';

const config = {
  SEARCH_MAINTENANCE_WORKER_ENABLED: true,
  USER_INTERACTION_RETENTION_DAYS: 180,
  EMBEDDING_JOB_RETENTION_DAYS: 30,
} as unknown as AppConfig;

function build() {
  const repository = {
    deleteInteractionsBefore: vi.fn().mockResolvedValue(3),
    deleteFinishedJobsBefore: vi.fn().mockResolvedValue(2),
    deleteExpiredSearchQueries: vi.fn().mockResolvedValue(4),
  } as unknown as SearchRepository;
  return { worker: new SearchMaintenanceWorker(repository, config), repository };
}

describe('SearchMaintenanceWorker', () => {
  it('удаляет старые сигналы, завершённые задачи и истёкшие разборы запросов', async () => {
    const { worker, repository } = build();

    await expect(worker.runOnce()).resolves.toEqual({ interactions: 3, jobs: 2, queries: 4 });
    expect(repository.deleteInteractionsBefore).toHaveBeenCalledTimes(1);
    expect(repository.deleteFinishedJobsBefore).toHaveBeenCalledTimes(1);
    expect(repository.deleteExpiredSearchQueries).toHaveBeenCalledTimes(1);
  });

  it('не роняет воркер при ошибке БД', async () => {
    const { worker, repository } = build();
    vi.mocked(repository.deleteInteractionsBefore).mockRejectedValueOnce(new Error('db down'));

    await expect(worker.runOnce()).resolves.toEqual({ interactions: 0, jobs: 0, queries: 0 });
  });
});
