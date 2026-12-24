import type { CreateSessionData, Session } from './session.entity.js';

export abstract class SessionRepository {
  abstract create(data: CreateSessionData): Promise<Session>;

  /** `null` — такого refresh-токена не выдавали. */
  abstract findByTokenHash(refreshTokenHash: string): Promise<Session | null>;

  /**
   * Ротация: текущая сессия отзывается и ссылается на новую, новая создаётся в том же
   * семействе. Обе записи меняются одной транзакцией.
   */
  abstract rotate(currentId: string, next: CreateSessionData): Promise<Session>;

  abstract revoke(id: string): Promise<void>;

  /** Отзыв всего семейства: используется, когда старый refresh-токен всплыл повторно. */
  abstract revokeFamily(familyId: string): Promise<void>;
}
