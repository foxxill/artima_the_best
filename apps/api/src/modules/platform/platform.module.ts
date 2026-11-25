import { Module } from '@nestjs/common';
import { PlatformSettingsService } from './application/platform-settings.service.js';
import { PlatformSettingRepository } from './domain/platform-setting.repository.js';
import { PrismaPlatformSettingRepository } from './infrastructure/prisma-platform-setting.repository.js';

/** Настроек пока немного: публичного API для чтения/записи в MVP нет (§7.5). */
@Module({
  providers: [
    PlatformSettingsService,
    PrismaPlatformSettingRepository,
    { provide: PlatformSettingRepository, useExisting: PrismaPlatformSettingRepository },
  ],
  exports: [PlatformSettingsService],
})
export class PlatformModule {}
