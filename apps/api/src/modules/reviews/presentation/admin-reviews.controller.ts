import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  adminReviewListQuerySchema,
  reviewModerationSchema,
  type AdminReviewListQueryBody,
  type ReviewModerationBody,
} from '../application/dto/review.dto.js';
import {
  ReviewService,
  type AdminReviewList,
  type AdminReviewView,
} from '../application/review.service.js';

/**
 * Модерация отзывов: список скрытых/видимых и возврат доступны `ADMIN` и `MODERATOR`
 * (этап 3 «Демо v2»).
 */
@Controller('admin/reviews')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'MODERATOR')
@RequireMfa()
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(adminReviewListQuerySchema)) query: AdminReviewListQueryBody,
  ): Promise<AdminReviewList> {
    return this.reviews.listForModeration(query);
  }

  @Post(':id/hide')
  hide(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewModerationSchema)) body: ReviewModerationBody,
  ): Promise<AdminReviewView> {
    return this.reviews.hide(principal.userId, id, body);
  }

  @Post(':id/restore')
  restore(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewModerationSchema)) body: ReviewModerationBody,
  ): Promise<AdminReviewView> {
    return this.reviews.restore(principal.userId, id, body);
  }
}
