import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { MediaService } from './media.service.js';

const CLEANUP_BATCH = 100;

/**
 * Очистка незавершённых и осиротевших файлов. Воркер живёт в модуле `media`
 * и читает только схему `media`: `MediaUsage` уже знает, где файл используется.
 */
@Injectable()
export class MediaCleanupWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaCleanupWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly media: MediaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.MEDIA_CLEANUP_WORKER_ENABLED || !this.config.isMediaConfigured) {
      return;
    }
    this.timer = setInterval(
      () => void this.runOnce(),
      this.config.MEDIA_CLEANUP_INTERVAL_MINUTES * 60_000,
    );
    // Не держим процесс живым только из-за таймера: в тестах и CLI это важно.
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Публично для тестов и ручного запуска. */
  async runOnce(): Promise<{ readonly pending: number; readonly ready: number }> {
    if (this.running) {
      return { pending: 0, ready: 0 };
    }
    this.running = true;
    try {
      const now = Date.now();
      const result = await this.media.cleanupOrphans({
        pendingBefore: new Date(now - this.config.MEDIA_PENDING_RETENTION_MINUTES * 60_000),
        readyBefore: new Date(now - this.config.MEDIA_READY_ORPHAN_RETENTION_HOURS * 3_600_000),
        limit: CLEANUP_BATCH,
      });
      if (result.pending + result.ready > 0) {
        this.logger.log(`media cleanup: pending ${result.pending}, ready ${result.ready}`);
      }
      return result;
    } catch (error) {
      this.logger.error(`media cleanup failed: ${String(error)}`);
      return { pending: 0, ready: 0 };
    } finally {
      this.running = false;
    }
  }
}
