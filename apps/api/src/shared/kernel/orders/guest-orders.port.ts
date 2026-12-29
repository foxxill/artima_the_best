/**
 * Контракт привязки гостевых заказов к аккаунту (этап 6.5, `CRT-20`). Живёт в kernel,
 * а не в модуле `orders`: порт нужен `identity` (`POST /api/auth/claim-orders`), а импорт
 * `orders` дал бы цикл — `orders` читает `shops`, а `shops` читает `identity`.
 *
 * Реализация — `orders.GuestOrderService`, регистрация — глобальный `OrdersPortsModule`.
 */
export interface ClaimGuestOrdersInput {
  readonly accountId: string;
  /** Email аккаунта: ссылка должна быть выдана на него же. */
  readonly email: string;
  /** Токен magic-link из письма: подтверждает владение заказом. */
  readonly token: string;
}

export interface ClaimGuestOrdersResult {
  readonly claimed: number;
}

export abstract class GuestOrdersPort {
  abstract claimOrders(input: ClaimGuestOrdersInput): Promise<ClaimGuestOrdersResult>;
}
