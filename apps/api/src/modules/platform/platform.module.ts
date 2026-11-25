import { Module } from '@nestjs/common';
import { IdempotencyService } from './application/idempotency.service.js';
import { PlatformSettingsService } from './application/platform-settings.service.js';
import { IdempotencyRepository } from './domain/idempotency.repository.js';
import { PlatformSettingRepository } from './domain/platform-setting.repository.js';
import { PrismaIdempotencyRepository } from './infrastructure/prisma-idempotency.repository.js';
import { PrismaPlatformSettingRepository } from './infrastructure/prisma-platform-setting.repository.js';

/** Настроек пока немного: публичного API для чтения/записи в MVP нет (§7.5). */
@Module({
  providers: [
    PlatformSettingsService,
    IdempotencyService,
    PrismaPlatformSettingRepository,
    PrismaIdempotencyRepository,
    { provide: PlatformSettingRepository, useExisting: PrismaPlatformSettingRepository },
    { provide: IdempotencyRepository, useExisting: PrismaIdempotencyRepository },
  ],
  exports: [PlatformSettingsService, IdempotencyService],
})
export class PlatformModule {}
