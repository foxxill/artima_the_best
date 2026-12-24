/** Серверная сессия: в БД только хеш refresh-токена, сам токен живёт в cookie. */
export interface Session {
  readonly id: string;
  readonly accountId: string;
  readonly familyId: string;
  readonly refreshTokenHash: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly replacedBySessionId: string | null;
}

/** Откуда пришла сессия — для аудита и отзыва подозрительных входов. */
export interface SessionMeta {
  readonly userAgent: string | null;
  readonly ip: string | null;
}

export interface CreateSessionData extends SessionMeta {
  readonly accountId: string;
  readonly familyId: string;
  readonly refreshTokenHash: string;
  readonly expiresAt: Date;
}
