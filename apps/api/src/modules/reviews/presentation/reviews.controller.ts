import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import {
  CurrentPrincipal,
  CurrentPrincipalOptional,
} from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import { OptionalAuthGuard } from '../../../shared/kernel/web/auth/optional-auth.guard.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  upsertReviewSchema,
  type UpsertReviewBody,
} from '../application/dto/review.dto.js';
import {
  ReviewService,
  type OwnReviewView,
  type ReviewEligibility,
  type ReviewList,
} from '../application/review.service.js';

/**
 * Отзывы товара (этап 9 «Демо v1»): список и право на отзыв публичны, отправка
 * требует входа. Скрытый товар отвечает `404 PRODUCT_NOT_FOUND` на все маршруты.
 */
@Controller('products')
export class ReviewsController {
  constructor(private readonly reviews: ReviewService) {}

  @Get(':productId/reviews')
  list(@Param('productId') productId: string): Promise<ReviewList> {
    return this.reviews.list(productId);
  }

  @Get(':productId/reviews/eligibility')
  @UseGuards(OptionalAuthGuard)
  eligibility(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Param('productId') productId: string,
  ): Promise<ReviewEligibility> {
    return this.reviews.eligibility(principal?.userId, productId);
  }

  @Put(':productId/reviews')
  @UseGuards(AuthGuard)
  upsert(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('productId') productId: string,
    @Body(new ZodValidationPipe(upsertReviewSchema)) body: UpsertReviewBody,
  ): Promise<OwnReviewView> {
    return this.reviews.upsert(principal.userId, productId, body);
  }
}
