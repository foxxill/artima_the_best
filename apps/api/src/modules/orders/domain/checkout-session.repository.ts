import type {
  CheckoutSessionRecord,
  CheckoutSessionStatus,
  CreateCheckoutSessionData,
  UpdateCheckoutSessionData,
} from './checkout-session.entity.js';

/** Черновики оформления заказа (этап 6.2, схема `orders`). */
export abstract class CheckoutSessionRepository {
  /** Открытая сессия покупателя: одна на покупателя, повторный вход продолжает её. */
  abstract findOpenByBuyer(buyerUserId: string): Promise<CheckoutSessionRecord | null>;

  abstract findById(id: string): Promise<CheckoutSessionRecord | null>;

  abstract create(data: CreateCheckoutSessionData): Promise<CheckoutSessionRecord>;

  abstract update(
    id: string,
    data: UpdateCheckoutSessionData,
  ): Promise<CheckoutSessionRecord>;

  abstract setStatus(id: string, status: CheckoutSessionStatus): Promise<void>;

  /** Открытые сессии с истёкшим сроком: их закрывает `ReservationSweeper`. */
  abstract listExpiredOpen(before: Date, limit: number): Promise<CheckoutSessionRecord[]>;
}
