import type { Role } from './account.entity.js';

/** Содержимое access-токена: `sub`, `email`, `roles` (MVP §5). */
export interface AuthUser {
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly Role[];
}
