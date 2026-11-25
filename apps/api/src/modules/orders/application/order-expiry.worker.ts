import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { IdempotencyService } from '../../platform/index.js';
import { OrderService } from './order.service.js';

const TICK_MS = 60_000;
const EXPIRED_RESERVATIONS_BATCH = 100;

/** Просрочка оплаты — один цикл в минуту, без очереди (MVP §8.4). */
@Injectable()
export class OrderExpiryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderExpiryWorker.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly orders: OrderService,
    private readonly idempotency: IdempotencyService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.PAYMENT_EXPIRY_WORKER_ENABLED) {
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
      const cancelled = await this.orders.expirePending();
      // Заказы уже сняли свои резервы; этот вызов закрывает только «осиротевшие»
      // строки, оставшиеся после падения процесса.
      const released = await this.orders.releaseExpiredReservations(EXPIRED_RESERVATIONS_BATCH);
      const pruned = await this.idempotency.pruneExpired();
      if (cancelled > 0 || released > 0 || pruned > 0) {
        this.logger.log(
          `expired orders: ${cancelled}, orphan reservations: ${released}, idempotency pruned: ${pruned}`,
        );
      }
      return cancelled;
    } catch (error) {
      this.logger.error(`order expiry failed: ${String(error)}`);
      return 0;
    }
  }
}