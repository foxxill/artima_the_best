import type { Profile, ProfilePatch } from './profile.entity.js';

export abstract class ProfileRepository {
  abstract findByAccountId(accountId: string): Promise<Profile | null>;

  /** Создаёт профиль, если его нет; существующий возвращает без изменений. */
  abstract ensure(accountId: string, displayName: string): Promise<Profile>;

  /** `null` — профиля нет. */
  abstract update(accountId: string, patch: ProfilePatch): Promise<Profile | null>;
}
