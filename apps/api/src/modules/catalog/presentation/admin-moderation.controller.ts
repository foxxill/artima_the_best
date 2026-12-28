import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  moderationDecisionSchema,
  moderationQueueQuerySchema,
  type ModerationDecisionBodySchema,
  type ModerationQueueQueryBody,
} from '../application/dto/product-moderation.dto.js';
import {
  ProductModerationService,
  type ModerationQueueItem,
  type ProductReview,
} from '../application/product-moderation.service.js';
import type { ModerationReason } from '../domain/moderation-reason.repository.js';

/**
 * Очередь ручной модерации листинга (этап 2.3, `ADM-06/07`): список товаров в работе
 * и решения модератора с причинами из словаря. Доступна `ADMIN` и `MODERATOR`.
 */
@Controller('admin/moderation/products')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'MODERATOR')
@RequireMfa()
export class AdminModerationController {
  constructor(private readonly moderation: ProductModerationService) {}

  @Get()
  queue(
    @Query(new ZodValidationPipe(moderationQueueQuerySchema)) query: ModerationQueueQueryBody,
  ): Promise<ModerationQueueItem[]> {
    return this.moderation.queue(query);
  }

  /** Словарь причин модерации: коды, подписи и поле карточки. */
  @Get('reasons')
  reasons(): Promise<ModerationReason[]> {
    return this.moderation.listReasons();
  }

  /** Взять товар в работу: `PENDING → IN_REVIEW`. */
  @Post(':id/take')
  take(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderationDecisionSchema)) body: ModerationDecisionBodySchema,
  ): Promise<ProductReview> {
    return this.moderation.take(principal.userId, id, body);
  }

  /** Одобрить карточку: `PENDING/IN_REVIEW → AUTO_REVIEW`. */
  @Post(':id/approve')
  approve(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderationDecisionSchema)) body: ModerationDecisionBodySchema,
  ): Promise<ProductReview> {
    return this.moderation.approve(principal.userId, id, body);
  }

  /** Вернуть на исправление с причинами по полям. */
  @Post(':id/request-changes')
  requestChanges(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderationDecisionSchema)) body: ModerationDecisionBodySchema,
  ): Promise<ProductReview> {
    return this.moderation.requestChanges(principal.userId, id, body);
  }

  /** Скрыть товар из очереди с сообщением бренду. */
  @Post(':id/hide')
  hide(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderationDecisionSchema)) body: ModerationDecisionBodySchema,
  ): Promise<ProductReview> {
    return this.moderation.hideFromQueue(principal.userId, id, body);
  }

  /** Эскалировать решение в Trust & Safety (событие без смены публикации). */
  @Post(':id/escalate')
  escalate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderationDecisionSchema)) body: ModerationDecisionBodySchema,
  ): Promise<ProductReview> {
    return this.moderation.escalate(principal.userId, id, body);
  }
}
