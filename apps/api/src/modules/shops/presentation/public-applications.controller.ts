import { Controller, Get, Param } from '@nestjs/common';
import { BrandApplicationService } from '../application/brand-application.service.js';
import type { PublicApplicationView } from '../domain/application.entity.js';

/**
 * Публичный статус заявки по токену из письма (PUB-26, этап 3.1): без входа.
 * Неизвестный токен — `404 APPLICATION_TOKEN_INVALID`.
 */
@Controller('applications')
export class PublicApplicationsController {
  constructor(private readonly applications: BrandApplicationService) {}

  @Get(':token')
  get(@Param('token') token: string): Promise<PublicApplicationView> {
    return this.applications.getPublicByToken(token);
  }
}
