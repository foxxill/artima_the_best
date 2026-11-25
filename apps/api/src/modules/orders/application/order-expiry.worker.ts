import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { OrderService } from './order.service.js';

const TICK_MS = 60_000;

/** Просрочка оплаты — один цикл в минуту, без очереди (MVP §8.4). */
@Injectable()
export class OrderExpiryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderExpiryWorker.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly orders: OrderService,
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
      if (cancelled > 0) {
        this.logger.log(`expired orders cancelled: ${cancelled}`);
      }
      return cancelled;
    } catch (error) {
      this.logger.error(`order expiry failed: ${String(error)}`);
      return 0;
    }
  }
}