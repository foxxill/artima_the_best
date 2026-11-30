import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { OrderRepository } from '../domain/order.repository.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const CLEANUP_BATCH = 100;

/**
 * Maintenance модуля `orders`: чистит `Checkout` без заказов.
 * Историю заказов не трогает: FK `Order.checkoutId` — `Restrict`.
 */
@Injectable()
export class OrderMaintenanceWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderMaintenanceWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly orders: OrderRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.ORDER_MAINTENANCE_WORKER_ENABLED) {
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
  async runOnce(): Promise<number> {
    if (this.running) {
      return 0;
    }
    this.running = true;
    try {
      const removed = await this.orders.deleteOrphanCheckoutsBefore(
        new Date(Date.now() - this.config.CHECKOUT_RETENTION_DAYS * DAY_MS),
        CLEANUP_BATCH,
      );
      if (removed > 0) {
        this.logger.log(`orders maintenance: checkouts ${removed}`);
      }
      return removed;
    } catch (error) {
      this.logger.error(`orders maintenance failed: ${String(error)}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
