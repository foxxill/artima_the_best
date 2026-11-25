import type { AuthUser } from '../auth-user.js';

export abstract class TokenIssuer {
  abstract issue(user: AuthUser): Promise<string>;

  /** `null` — подпись неверна, токен просрочен или это не наш токен. */
  abstract verify(token: string): Promise<AuthUser | null>;
}
