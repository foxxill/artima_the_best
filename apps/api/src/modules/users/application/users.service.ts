import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { Profile, ProfilePatch } from '../domain/profile.entity.js';
import { ProfileRepository } from '../domain/profile.repository.js';

/** Публичный API модуля `users` (MVP §4). */
@Injectable()
export class UsersService {
  constructor(private readonly profiles: ProfileRepository) {}

  /** Вызывается при каждом входе: первый создаёт профиль, повторный его дочитывает. */
  ensureProfile(accountId: string, displayName: string): Promise<Profile> {
    return this.profiles.ensure(accountId, displayName);
  }

  async getProfile(accountId: string): Promise<Profile> {
    const profile = await this.profiles.findByAccountId(accountId);
    if (!profile) {
      throw DomainError.notFound('PROFILE_NOT_FOUND', 'Профиль не найден');
    }
    return profile;
  }

  async updateProfile(accountId: string, patch: ProfilePatch): Promise<Profile> {
    const updated = await this.profiles.update(accountId, patch);
    if (!updated) {
      throw DomainError.notFound('PROFILE_NOT_FOUND', 'Профиль не найден');
    }
    return updated;
  }
}
