import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { SearchRepository } from '../domain/search.repository.js';
import { VisualSearchService } from './visual-search.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Maintenance модуля `search`: TTL сигналов интереса, завершённых задач,
 * разборов запросов и референсов визуального поиска (этап 5.2, `D-15`).
 * Воркер читает только схемы `search` и `ai` — при выносе в сервис переезжает вместе с ними.
 */
@Injectable()
export class SearchMaintenanceWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SearchMaintenanceWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly search: SearchRepository,
    private readonly visualSearch: VisualSearchService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.SEARCH_MAINTENANCE_WORKER_ENABLED) {
      return;
    }
    this.timer = setInterval(
      () => void this.runOnce(),
      this.config.MAINTENANCE_INTERVAL_MINUTES * 60_000,
    );
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Публично для тестов и ручного запуска. */
  async runOnce(): Promise<{
    readonly interactions: number;
    readonly jobs: number;
    readonly queries: number;
    readonly references: number;
  }> {
    if (this.running) {
      return { interactions: 0, jobs: 0, queries: 0, references: 0 };
    }
    this.running = true;
    try {
      const now = Date.now();
      const interactions = await this.search.deleteInteractionsBefore(
        new Date(now - this.config.USER_INTERACTION_RETENTION_DAYS * DAY_MS),
      );
      const jobs = await this.search.deleteFinishedJobsBefore(
        new Date(now - this.config.EMBEDDING_JOB_RETENTION_DAYS * DAY_MS),
      );
      // Разборы запросов (`ai.SearchQuery`, этап 5.1) живут по своему TTL (`D-15`).
      const queries = await this.search.deleteExpiredSearchQueries(new Date(now));
      // Референсы визуального поиска (`ai.ImageReference`, этап 5.2): строка, вектор и файл.
      const references = await this.visualSearch.cleanupExpired(this.config.AI_IMAGE_CLEANUP_BATCH);
      if (interactions + jobs + queries + references > 0) {
        this.logger.log(
          `search maintenance: interactions ${interactions}, jobs ${jobs}, queries ${queries}, references ${references}`,
        );
      }
      return { interactions, jobs, queries, references };
    } catch (error) {
      this.logger.error(`search maintenance failed: ${String(error)}`);
      return { interactions: 0, jobs: 0, queries: 0, references: 0 };
    } finally {
      this.running = false;
    }
  }
}
