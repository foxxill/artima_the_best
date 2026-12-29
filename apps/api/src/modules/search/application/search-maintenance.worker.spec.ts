import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { SearchRepository } from '../domain/search.repository.js';
import { SearchMaintenanceWorker } from './search-maintenance.worker.js';
import type { VisualSearchService } from './visual-search.service.js';

const config = {
  SEARCH_MAINTENANCE_WORKER_ENABLED: true,
  USER_INTERACTION_RETENTION_DAYS: 180,
  EMBEDDING_JOB_RETENTION_DAYS: 30,
  AI_IMAGE_CLEANUP_BATCH: 50,
} as unknown as AppConfig;

function build() {
  const repository = {
    deleteInteractionsBefore: vi.fn().mockResolvedValue(3),
    deleteFinishedJobsBefore: vi.fn().mockResolvedValue(2),
    deleteExpiredSearchQueries: vi.fn().mockResolvedValue(4),
  } as unknown as SearchRepository;
  const visualSearch = {
    cleanupExpired: vi.fn().mockResolvedValue(1),
  } as unknown as VisualSearchService;
  return {
    worker: new SearchMaintenanceWorker(repository, visualSearch, config),
    repository,
    visualSearch,
  };
}

describe('SearchMaintenanceWorker', () => {
  it('удаляет старые сигналы, задачи, разборы запросов и истёкшие референсы', async () => {
    const { worker, repository, visualSearch } = build();

    await expect(worker.runOnce()).resolves.toEqual({
      interactions: 3,
      jobs: 2,
      queries: 4,
      references: 1,
    });
    expect(repository.deleteInteractionsBefore).toHaveBeenCalledTimes(1);
    expect(repository.deleteFinishedJobsBefore).toHaveBeenCalledTimes(1);
    expect(repository.deleteExpiredSearchQueries).toHaveBeenCalledTimes(1);
    expect(visualSearch.cleanupExpired).toHaveBeenCalledWith(50);
  });

  it('не роняет воркер при ошибке БД', async () => {
    const { worker, repository } = build();
    vi.mocked(repository.deleteInteractionsBefore).mockRejectedValueOnce(new Error('db down'));

    await expect(worker.runOnce()).resolves.toEqual({
      interactions: 0,
      jobs: 0,
      queries: 0,
      references: 0,
    });
  });
});
