import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  reviewModerationSchema,
  type ReviewModerationBody,
} from '../application/dto/review.dto.js';
import { ReviewService, type AdminReviewView } from '../application/review.service.js';

/** Модерация отзывов: скрытие и возврат доступны `ADMIN` и `MODERATOR`. */
@Controller('admin/reviews')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN', 'MODERATOR')
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewService) {}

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
