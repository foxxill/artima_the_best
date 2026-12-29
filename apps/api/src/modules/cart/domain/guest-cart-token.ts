import { createHash } from 'node:crypto';

/**
 * Хеш токена гостевой корзины (этап 6.1): в БД лежит только SHA-256, сам токен
 * знает лишь браузер. Утечка таблицы не даёт доступа к чужим корзинам.
 */
export function hashGuestCartToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
