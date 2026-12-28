import { Body, Controller, Get, Param, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import {
  ShopPermission,
  ShopPermissionGuard,
} from '../../../shared/kernel/web/auth/shop-permission.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  replyToReviewSchema,
  sellerReviewListQuerySchema,
  type ReplyToReviewBody,
  type SellerReviewListQueryBody,
} from '../application/dto/review.dto.js';
import {
  ReviewService,
  type ReviewReplyView,
  type SellerReviewList,
} from '../application/review.service.js';

/**
 * Отзывы бренда в кабинете (этап 8 «Кабинеты v1»): владелец мастерской видит отзывы
 * своего бренда в любом статусе и отвечает на них. Чужой отзыв — `404 REVIEW_NOT_FOUND`.
 */
@Controller('seller/reviews')
@UseGuards(AuthGuard, RolesGuard, ShopPermissionGuard)
@Roles('SELLER')
export class SellerReviewsController {
  constructor(private readonly reviews: ReviewService) {}

  @Get()
  @ShopPermission('ORDERS', 'READ')
  list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(sellerReviewListQuerySchema)) query: SellerReviewListQueryBody,
  ): Promise<SellerReviewList> {
    return this.reviews.listForSeller(principal.userId, query);
  }

  @Put(':id/reply')
  @ShopPermission('ORDERS', 'FULL')
  reply(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(replyToReviewSchema)) body: ReplyToReviewBody,
  ): Promise<ReviewReplyView> {
    return this.reviews.reply(principal.userId, id, body);
  }
}
