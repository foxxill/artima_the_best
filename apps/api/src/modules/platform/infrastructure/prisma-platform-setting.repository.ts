import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { PlatformSettingRepository } from '../domain/platform-setting.repository.js';

@Injectable()
export class PrismaPlatformSettingRepository extends PlatformSettingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(key: string): Promise<unknown | null> {
    const row = await this.prisma.platformSetting.findUnique({
      where: { key },
      select: { value: true },
    });
    return row?.value ?? null;
  }

  async upsert(key: string, value: unknown): Promise<void> {
    const json = value as Prisma.InputJsonValue;
    await this.prisma.platformSetting.upsert({
      where: { key },
      create: { key, value: json },
      update: { value: json },
    });
  }
}
