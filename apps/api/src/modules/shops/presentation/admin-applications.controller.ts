import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  ApplicationReviewService,
  type ApplicationQueueItem,
  type ApplicationReviewView,
} from '../application/application-review.service.js';
import {
  applicationAssignSchema,
  applicationDecisionSchema,
  applicationQueueQuerySchema,
  type ApplicationAssignBody,
  type ApplicationDecisionBody,
  type ApplicationQueueQuery,
} from '../application/dto/application-review.dto.js';
import type { ApplicationReason } from '../domain/application-reason.repository.js';

/**
 * Очередь заявок брендов и решения куратора (этап 3.2, `ADM-02/03`): фильтры
 * `stage`/`risk`/`curator`, назначение куратора и решение с чек-листом критериев.
 * Доступна `ADMIN` и `MODERATOR`.
 */
@Controller('admin/applications')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'MODERATOR')
@RequireMfa()
export class AdminApplicationsController {
  constructor(private readonly review: ApplicationReviewService) {}

  @Get()
  queue(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(applicationQueueQuerySchema)) query: ApplicationQueueQuery,
  ): Promise<ApplicationQueueItem[]> {
    return this.review.queue(query, principal.userId);
  }

  /** Словарь внутренних причин решения: коды, подписи и действие. */
  @Get('reasons')
  reasons(): Promise<ApplicationReason[]> {
    return this.review.listReasons();
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<ApplicationReviewView> {
    return this.review.getReview(id);
  }

  /** Взять заявку в работу (`SUBMITTED → IN_REVIEW`) или назначить другого сотрудника. */
  @Post(':id/assign')
  assign(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(applicationAssignSchema)) body: ApplicationAssignBody,
  ): Promise<ApplicationReviewView> {
    return this.review.assign(principal.userId, id, body.curatorUserId);
  }

  /** Решение по заявке: чек-лист, причина из словаря и публичное сообщение. */
  @Post(':id/decision')
  decide(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(applicationDecisionSchema)) body: ApplicationDecisionBody,
  ): Promise<ApplicationReviewView> {
    return this.review.decide(principal.userId, id, body);
  }
}
