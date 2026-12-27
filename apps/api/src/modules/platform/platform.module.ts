import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { IdempotencyService } from './application/idempotency.service.js';
import { PlatformMaintenanceWorker } from './application/platform-maintenance.worker.js';
import { PlatformSettingsService } from './application/platform-settings.service.js';
import { SystemStateService } from './application/system-state.service.js';
import { IdempotencyRepository } from './domain/idempotency.repository.js';
import { PlatformSettingRepository } from './domain/platform-setting.repository.js';
import { SystemStateRepository } from './domain/system-state.repository.js';
import { PrismaIdempotencyRepository } from './infrastructure/prisma-idempotency.repository.js';
import { PrismaPlatformSettingRepository } from './infrastructure/prisma-platform-setting.repository.js';
import { PrismaSystemStateRepository } from './infrastructure/prisma-system-state.repository.js';
import { AdminSystemController } from './presentation/admin-system.controller.js';
import { MaintenanceInterceptor } from './presentation/maintenance.interceptor.js';
import { SystemController } from './presentation/system.controller.js';

/**
 * Платформенные поверхности: настройки, идемпотентность и (этап 0.3 программы) флаги,
 * системный баннер, окна обслуживания. Режим обслуживания проверяет глобальный
 * интерсептор — он регистрируется здесь, потому что ему нужен `SystemStateService`.
 */
@Module({
  controllers: [SystemController, AdminSystemController],
  providers: [
    PlatformSettingsService,
    IdempotencyService,
    SystemStateService,
    PlatformMaintenanceWorker,
    MaintenanceInterceptor,
    { provide: APP_INTERCEPTOR, useExisting: MaintenanceInterceptor },
    PrismaPlatformSettingRepository,
    PrismaIdempotencyRepository,
    PrismaSystemStateRepository,
    { provide: PlatformSettingRepository, useExisting: PrismaPlatformSettingRepository },
    { provide: IdempotencyRepository, useExisting: PrismaIdempotencyRepository },
    { provide: SystemStateRepository, useExisting: PrismaSystemStateRepository },
  ],
  exports: [PlatformSettingsService, IdempotencyService, SystemStateService],
})
export class PlatformModule {}

