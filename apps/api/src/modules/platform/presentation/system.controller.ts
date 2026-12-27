import { Controller, Get } from '@nestjs/common';
import { SystemStateService } from '../application/system-state.service.js';
import type { SystemStatus } from '../domain/system-state.entity.js';

/**
 * Системный статус витрины (этап 0.3 программы): флаги, баннер, обслуживание, время сервера.
 * Публичный маршрут без авторизации — витрине он нужен до входа.
 */
@Controller('system')
export class SystemController {
  constructor(private readonly system: SystemStateService) {}

  @Get('status')
  status(): Promise<SystemStatus> {
    return this.system.status();
  }
}
