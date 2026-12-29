import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { CheckoutSessionService } from './checkout-session.service.js';
import { OrderService } from './order.service.js';

const TICK_MS = 60_000;
const SWEEP_BATCH = 50;

/**
 * `ReservationSweeper` (этап 6.3): закрывает истёкшие checkout-сессии и снимает
 * их резервы, а также освобождает «осиротевшие» истёкшие брони. Флаг —
 * `PAYMENT_EXPIRY_WORKER_ENABLED`: окно резерва совпадает с окном оплаты.
 */
@Injectable()
export class ReservationSweeper implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReservationSweeper.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly sessions: CheckoutSessionService,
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
      const expiredSessions = await this.sessions.expireSessions(SWEEP_BATCH);
      const released = await this.orders.releaseExpiredReservations(SWEEP_BATCH);
      if (expiredSessions > 0 || released > 0) {
        this.logger.log(
          `expired sessions: ${expiredSessions}, orphan reservations: ${released}`,
        );
      }
      return expiredSessions;
    } catch (error) {
      this.logger.error(`reservation sweep failed: ${String(error)}`);
      return 0;
    }
  }
}
