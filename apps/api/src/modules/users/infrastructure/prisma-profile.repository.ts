import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { Profile, ProfilePatch } from '../domain/profile.entity.js';
import { ProfileRepository } from '../domain/profile.repository.js';

interface ProfileRow {
  id: string;
  accountId: string;
  displayName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PrismaProfileRepository extends ProfileRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByAccountId(accountId: string): Promise<Profile | null> {
    const row = await this.prisma.profile.findUnique({ where: { accountId } });
    return row ? toProfile(row) : null;
  }

  async ensure(accountId: string, displayName: string): Promise<Profile> {
    try {
      // `update: {}` — повторный вход не перезаписывает то, что пользователь отредактировал.
      const row = await this.prisma.profile.upsert({
        where: { accountId },
        create: { accountId, displayName },
        update: {},
      });
      return toProfile(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.findByAccountId(accountId);
        if (existing) {
          return existing;
        }
      }
      throw error;
    }
  }

  async update(accountId: string, patch: ProfilePatch): Promise<Profile | null> {
    const existing = await this.prisma.profile.findUnique({ where: { accountId } });
    if (!existing) {
      return null;
    }

    // `undefined` Prisma трактует как «не менять», `null` — как «очистить».
    const row = await this.prisma.profile.update({
      where: { accountId },
      data: {
        displayName: patch.displayName,
        phone: patch.phone,
        avatarUrl: patch.avatarUrl,
      },
    });
    return toProfile(row);
  }
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    accountId: row.accountId,
    displayName: row.displayName,
    phone: row.phone,
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
