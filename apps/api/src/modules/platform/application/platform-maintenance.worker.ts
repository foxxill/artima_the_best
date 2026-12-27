import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { SystemStateService } from './system-state.service.js';

const TICK_MS = 60_000;

/**
 * Воркер платформы (этап 0.3 программы): раз в минуту фиксирует переходы режима
 * обслуживания в логах и чистит старые окна. Само включение/выключение делает время,
 * а не запись в БД, поэтому тик не может «залипнуть» в неверном состоянии.
 */
@Injectable()
export class PlatformMaintenanceWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformMaintenanceWorker.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly system: SystemStateService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.PLATFORM_WORKER_ENABLED) {
      return;
    }
    this.timer = setInterval(() => void this.runOnce(), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runOnce(): Promise<number> {
    try {
      const result = await this.system.syncMaintenance(new Date());
      return result.cleaned;
    } catch (error) {
      this.logger.error(`Тик платформы не удался: ${String(error)}`);
      return 0;
    }
  }
}
