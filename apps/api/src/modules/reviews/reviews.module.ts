import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { OrdersModule } from '../orders/index.js';
import { ShopsModule } from '../shops/index.js';
import { UsersModule } from '../users/index.js';
import { ReviewService } from './application/review.service.js';
import { ReviewRepository } from './domain/review.repository.js';
import { PrismaReviewRepository } from './infrastructure/prisma-review.repository.js';
import { AdminReviewsController } from './presentation/admin-reviews.controller.js';
import { MeReviewsController } from './presentation/me-reviews.controller.js';
import { ReviewsController } from './presentation/reviews.controller.js';
import { SellerReviewsController } from './presentation/seller-reviews.controller.js';

@Module({
  imports: [CatalogModule, OrdersModule, ShopsModule, UsersModule],
  controllers: [
    ReviewsController,
    AdminReviewsController,
    MeReviewsController,
    SellerReviewsController,
  ],
  providers: [
    ReviewService,
    PrismaReviewRepository,
    { provide: ReviewRepository, useExisting: PrismaReviewRepository },
  ],
  exports: [ReviewService],
})
export class ReviewsModule {}
