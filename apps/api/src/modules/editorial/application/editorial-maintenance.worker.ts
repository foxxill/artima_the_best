import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { SelectionService } from './selection.service.js';

const TICK_MS = 60_000;

/**
 * Воркер редакции (этап 4.5): раз в минуту снимает просроченные метки «Выбор редакции»
 * (`D-17`) и убирает из подборок ставшие недоступными товары (`CAT-16`). Правила — в
 * `SelectionService.runMaintenance`, чтобы ручной запуск и тик шли одним путём.
 */
@Injectable()
export class EditorialMaintenanceWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EditorialMaintenanceWorker.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly selections: SelectionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.EDITORIAL_WORKER_ENABLED) {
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
      const result = await this.selections.runMaintenance(new Date());
      if (result.expiredSelections > 0 || result.hiddenItems > 0) {
        this.logger.log(
          `Редакция: снято меток ${result.expiredSelections}, скрыто товаров из подборок ${result.hiddenItems}`,
        );
      }
      return result.expiredSelections + result.hiddenItems;
    } catch (error) {
      this.logger.error(`Тик редакции не удался: ${String(error)}`);
      return 0;
    }
  }
}
