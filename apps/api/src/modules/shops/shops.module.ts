import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { MediaModule } from '../media/index.js';
import { ApplicationReviewService } from './application/application-review.service.js';
import { Brand360Service } from './application/brand-360.service.js';
import { BrandApplicationService } from './application/brand-application.service.js';
import { ShopModerationService } from './application/shop-moderation.service.js';
import { ShopsService } from './application/shops.service.js';
import { ApplicationReasonRepository } from './domain/application-reason.repository.js';
import { ApplicationRepository } from './domain/application.repository.js';
import { BrandNoteRepository } from './domain/brand-note.repository.js';
import { OnboardingChecklistRepository } from './domain/onboarding-checklist.repository.js';
import { ShopRepository } from './domain/shop.repository.js';
import { PrismaApplicationReasonRepository } from './infrastructure/prisma-application-reason.repository.js';
import { PrismaApplicationRepository } from './infrastructure/prisma-application.repository.js';
import { PrismaBrandNoteRepository } from './infrastructure/prisma-brand-note.repository.js';
import { PrismaOnboardingChecklistRepository } from './infrastructure/prisma-onboarding-checklist.repository.js';
import { PrismaShopRepository } from './infrastructure/prisma-shop.repository.js';
import { AdminApplicationsController } from './presentation/admin-applications.controller.js';
import { AdminBrandsController } from './presentation/admin-brands.controller.js';
import { AdminShopsController } from './presentation/admin-shops.controller.js';
import { BrandApplicationController } from './presentation/brand-application.controller.js';
import { PublicApplicationsController } from './presentation/public-applications.controller.js';
import { ShopsController } from './presentation/shops.controller.js';

@Module({
  imports: [IdentityModule, MediaModule],
  controllers: [
    ShopsController,
    BrandApplicationController,
    PublicApplicationsController,
    AdminShopsController,
    AdminApplicationsController,
    AdminBrandsController,
  ],
  providers: [
    ShopsService,
    BrandApplicationService,
    ShopModerationService,
    ApplicationReviewService,
    Brand360Service,
    PrismaShopRepository,
    PrismaApplicationRepository,
    PrismaApplicationReasonRepository,
    PrismaBrandNoteRepository,
    PrismaOnboardingChecklistRepository,
    { provide: ShopRepository, useExisting: PrismaShopRepository },
    { provide: ApplicationRepository, useExisting: PrismaApplicationRepository },
    { provide: ApplicationReasonRepository, useExisting: PrismaApplicationReasonRepository },
    { provide: BrandNoteRepository, useExisting: PrismaBrandNoteRepository },
    { provide: OnboardingChecklistRepository, useExisting: PrismaOnboardingChecklistRepository },
  ],
  exports: [ShopsService],
})
export class ShopsModule {}
