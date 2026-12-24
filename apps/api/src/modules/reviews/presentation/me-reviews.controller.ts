import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ReviewService, type OwnReviewListItem } from '../application/review.service.js';

/**
 * Свои отзывы покупателя (этап 1 «Кабинеты v1»): только текущий пользователь,
 * скрытые модератором отзывы тоже видны — с пометкой статуса.
 */
@Controller('me')
@UseGuards(AuthGuard)
export class MeReviewsController {
  constructor(private readonly reviews: ReviewService) {}

  @Get('reviews')
  listMine(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<OwnReviewListItem[]> {
    return this.reviews.listMine(principal.userId);
  }
}
