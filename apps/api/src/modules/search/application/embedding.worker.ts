import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { buildDocument } from '../domain/build-document.js';
import {
  MAX_EMBEDDING_ATTEMPTS,
  nextRunAfter,
} from '../domain/embedding-job.entity.js';
import { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import type { ClaimedEmbeddingJob } from '../domain/search.repository.js';
import { SearchRepository } from '../domain/search.repository.js';
import { hashDocument } from '../domain/source-hash.js';

/** Пачка и интервал цикла: rate limit провайдера важнее скорости (MVP §7.3). */
const BATCH_SIZE = 5;
const POLL_INTERVAL_MS = 2_000;
/** `RUNNING` дольше этого считается зависшей после падения процесса. */
const STALE_RUNNING_MS = 10 * 60 * 1000;
const RECOVERY_BATCH = 100;

/**
 * Воркер пересчёта в процессе API: отдельный процесс в MVP не нужен (§7.1).
 * Захват задач — `FOR UPDATE SKIP LOCKED`, поэтому второй инстанс не мешает.
 */
@Injectable()
export class EmbeddingWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmbeddingWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;

  constructor(
    private readonly search: SearchRepository,
    private readonly provider: EmbeddingProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.config.EMBEDDING_WORKER_ENABLED) {
      this.logger.log('воркер выключен: EMBEDDING_WORKER_ENABLED=false');
      return;
    }
    if (!this.config.isEmbeddingConfigured) {
      this.logger.warn('воркер не запущен: нет AI_BASE_URL, AI_API_KEY или EMBEDDING_MODEL');
      return;
    }
    const recovered = await this.recoverStaleJobs();
    if (recovered > 0) {
      this.logger.warn(`восстановлено зависших задач: ${recovered}`);
    }
    this.logger.log(`воркер запущен: модель ${this.provider.model}, пачка ${BATCH_SIZE}`);
    this.schedule();
  }

  /** Публично для тестов и ручного восстановления после аварийного рестарта. */
  async recoverStaleJobs(): Promise<number> {
    return this.search.recoverStaleRunning(
      new Date(Date.now() - STALE_RUNNING_MS),
      RECOVERY_BATCH,
    );
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** Один проход: его же дергают тесты, чтобы не ждать таймер. */
  async runOnce(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const jobs = await this.search.claimJobs(BATCH_SIZE);
      for (const job of jobs) {
        await this.process(job);
      }
    } finally {
      this.running = false;
    }
  }

  private schedule(): void {
    if (this.stopped) {
      return;
    }
    this.timer = setTimeout(() => {
      void this.runOnce()
        .catch((error: unknown) => this.logger.error(`цикл воркера: ${describe(error)}`))
        .finally(() => this.schedule());
    }, POLL_INTERVAL_MS);
    // Не держим процесс живым только из-за таймера: в тестах и CLI это важно.
    this.timer.unref();
  }

  private async process(job: ClaimedEmbeddingJob): Promise<void> {
    try {
      const source = await this.search.loadSource(job.productId);
      if (!source) {
        // Товар удалён — пересчитывать нечего, задача закрывается без вызова модели.
        await this.search.markDone(job.id);
        return;
      }

      const document = buildDocument(source);
      const sourceHash = hashDocument(document, this.provider.model, this.provider.dimensions);

      const existingHash = await this.search.findEmbeddingSourceHash(
        job.productId,
        this.provider.model,
      );
      if (existingHash === sourceHash) {
        // Вектор для этого документа уже есть: повторный пересчёт не тратит токены (§7.7).
        await this.search.markDone(job.id);
        return;
      }

      const [vector] = await this.provider.embed([document]);
      if (!vector || vector.length !== this.provider.dimensions) {
        throw new Error(
          `EMBEDDING_DIMENSION_MISMATCH: ожидалось ${this.provider.dimensions}, получено ${vector?.length ?? 0}`,
        );
      }

      // `false` — снимок уже новее, а новая задача поставлена `apply`; старую закрываем.
      await this.search.saveDocAndEmbedding({
        source,
        document,
        sourceHash,
        model: this.provider.model,
        vector,
      });
      await this.search.markDone(job.id);
    } catch (error) {
      await this.fail(job, error);
    }
  }

  private async fail(job: ClaimedEmbeddingJob, error: unknown): Promise<void> {
    const message = describe(error);
    if (job.attempts >= MAX_EMBEDDING_ATTEMPTS) {
      await this.search.markFailed(job.id, message);
      this.logger.error(
        `задача ${job.id} (товар ${job.productId}) провалилась после ${job.attempts} попыток: ${message}`,
      );
      return;
    }

    await this.search.scheduleRetry(job.id, nextRunAfter(job.attempts), message);
    this.logger.warn(
      `задача ${job.id} (товар ${job.productId}), попытка ${job.attempts}: ${message}`,
    );
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
