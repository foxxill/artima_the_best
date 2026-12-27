import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { SellerCatalogService } from './seller-catalog.service.js';

const TICK_MS = 60_000;
const PUBLISH_BATCH = 50;

/**
 * Отложенная публикация товаров (этап 7 «Кабинеты v1»): один тик в минуту, по образцу
 * `OrderExpiryWorker`. Работа с данными — в `SellerCatalogService.publishScheduled`,
 * чтобы правила публикации оставались в одном месте с ручной публикацией.
 */
@Injectable()
export class ProductPublishWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProductPublishWorker.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly catalog: SellerCatalogService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.PRODUCT_PUBLISH_WORKER_ENABLED) {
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
      const published = await this.catalog.publishScheduled(new Date(), PUBLISH_BATCH);
      if (published.length > 0) {
        this.logger.log(`Опубликовано по расписанию: ${published.length}`);
      }
      return published.length;
    } catch (error) {
      this.logger.error(`Отложенная публикация не удалась: ${String(error)}`);
      return 0;
    }
  }
}
