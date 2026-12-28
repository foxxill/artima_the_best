import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  bannerSchema,
  featureFlagPatchSchema,
  maintenanceWindowSchema,
  type BannerBody,
  type FeatureFlagPatchBody,
  type MaintenanceWindowBody,
} from '../application/dto/system.dto.js';
import { SystemStateService } from '../application/system-state.service.js';
import type {
  ActiveBanner,
  ActiveMaintenance,
  FeatureFlagView,
} from '../domain/system-state.entity.js';

/**
 * Системные поверхности (этап 0.3 программы): администратор включает баннер и обслуживание
 * без деплоя. Флаги создаёт миграция/сид — здесь меняются только значения.
 */
@Controller('admin/system')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN')
@RequireMfa()
export class AdminSystemController {
  constructor(private readonly system: SystemStateService) {}

  @Get('flags')
  listFlags(): Promise<FeatureFlagView[]> {
    return this.system.listFlags();
  }

  @Patch('flags/:key')
  setFlag(
    @Param('key') key: string,
    @Body(new ZodValidationPipe(featureFlagPatchSchema)) body: FeatureFlagPatchBody,
  ): Promise<FeatureFlagView> {
    return this.system.setFlag(key, body);
  }

  @Get('banner')
  banner(): Promise<ActiveBanner | null> {
    return this.system.getBanner();
  }

  @Put('banner')
  setBanner(
    @Body(new ZodValidationPipe(bannerSchema)) body: BannerBody,
  ): Promise<ActiveBanner | null> {
    return this.system.setBanner(body);
  }

  @Delete('banner')
  @HttpCode(204)
  async clearBanner(): Promise<void> {
    await this.system.clearBanner();
  }

  @Post('maintenance')
  scheduleMaintenance(
    @Body(new ZodValidationPipe(maintenanceWindowSchema)) body: MaintenanceWindowBody,
  ): Promise<ActiveMaintenance> {
    return this.system.scheduleMaintenance(body);
  }
}
