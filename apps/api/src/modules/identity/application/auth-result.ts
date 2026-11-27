import type { Profile } from '../../users/index.js';
import type { AuthUser } from '../domain/auth-user.js';

/** Общий результат входа и регистрации: cookie ставит контроллер. */
export interface AuthResult {
  readonly token: string;
  readonly user: AuthUser;
  readonly profile: Profile;
}
