/** Максимальная задержка повтора: сутки — дальше письмо честнее пометить `FAILED`. */
const MAX_RETRY_SECONDS = 24 * 60 * 60;

/**
 * Аренда захваченного письма: на это время `runAfter` уезжает вперёд, чтобы второй
 * воркер не взял ту же строку. Если процесс упал во время отправки, письмо вернётся
 * в очередь само — доставка «хотя бы один раз», без молчаливых потерь.
 */
export const OUTBOX_LEASE_SECONDS = 10 * 60;

/** Захваченное воркером письмо: `attempts` уже увеличен в SQL захвата. */
export interface ClaimedNotification {
  readonly id: string;
  readonly templateCode: string;
  readonly recipientEmail: string;
  readonly data: Readonly<Record<string, string>>;
  readonly attempts: number;
}

/**
 * Экспоненциальная задержка повтора: `base × 2^(attempts-1)`, но не больше суток.
 * `attempts` — число уже сделанных попыток, поэтому первая ошибка ждёт ровно `base`.
 */
export function nextNotificationRunAfter(
  attempts: number,
  baseSeconds: number,
  now: Date = new Date(),
): Date {
  const exponent = Math.max(0, attempts - 1);
  const delaySeconds = Math.min(baseSeconds * 2 ** exponent, MAX_RETRY_SECONDS);
  return new Date(now.getTime() + delaySeconds * 1000);
}
