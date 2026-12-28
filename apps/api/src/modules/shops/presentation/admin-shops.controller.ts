import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  shopDecisionSchema,
  shopQueueQuerySchema,
  type ShopDecisionBody,
  type ShopQueueQuery,
} from '../application/dto/brand-application.dto.js';
import {
  ShopModerationService,
  type ModerationQueueItem,
} from '../application/shop-moderation.service.js';
import type { ShopReview } from '../domain/shop.entity.js';

/** Модерация брендов: очередь и решения. Доступна `ADMIN` и `MODERATOR`. */
@Controller('admin/shops')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'MODERATOR')
@RequireMfa()
export class AdminShopsController {
  constructor(private readonly moderation: ShopModerationService) {}

  @Get()
  queue(
    @Query(new ZodValidationPipe(shopQueueQuerySchema)) query: ShopQueueQuery,
  ): Promise<ModerationQueueItem[]> {
    return this.moderation.queue(query.status ?? 'PENDING_REVIEW');
  }

  @Get(':id')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ShopReview> {
    return this.moderation.getForReview(principal.userId, id);
  }

  @Post(':id/decision')
  decide(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(shopDecisionSchema)) body: ShopDecisionBody,
  ): Promise<ShopReview> {
    return this.moderation.decide(principal.userId, id, body);
  }
}
