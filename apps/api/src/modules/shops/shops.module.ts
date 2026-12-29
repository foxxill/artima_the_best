import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { MediaModule } from '../media/index.js';
import { ApplicationReviewService } from './application/application-review.service.js';
import { Brand360Service } from './application/brand-360.service.js';
import { BrandApplicationService } from './application/brand-application.service.js';
import { BrandDirectoryService } from './application/brand-directory.service.js';
import { BrandPublicService } from './application/brand-public.service.js';
import { OnboardingService } from './application/onboarding.service.js';
import { ShopAccessService } from './application/shop-access.service.js';
import { ShopModerationService } from './application/shop-moderation.service.js';
import { ShopsService } from './application/shops.service.js';
import { SpaceService } from './application/space.service.js';
import { TeamService } from './application/team.service.js';
import { VacationService } from './application/vacation.service.js';
import { AgreementRepository } from './domain/agreement.repository.js';
import { ApplicationReasonRepository } from './domain/application-reason.repository.js';
import { ApplicationRepository } from './domain/application.repository.js';
import { BrandNoteRepository } from './domain/brand-note.repository.js';
import { OnboardingChecklistRepository } from './domain/onboarding-checklist.repository.js';
import { VerificationProvider } from './domain/ports/verification-provider.port.js';
import { ShopRepository } from './domain/shop.repository.js';
import { ShopSpaceRepository } from './domain/space.repository.js';
import { TeamRepository } from './domain/team.repository.js';
import { VerificationCaseRepository } from './domain/verification.repository.js';
import { FakeVerificationProvider } from './infrastructure/fake-verification.provider.js';
import { PrismaAgreementRepository } from './infrastructure/prisma-agreement.repository.js';
import { PrismaApplicationReasonRepository } from './infrastructure/prisma-application-reason.repository.js';
import { PrismaApplicationRepository } from './infrastructure/prisma-application.repository.js';
import { PrismaBrandNoteRepository } from './infrastructure/prisma-brand-note.repository.js';
import { PrismaOnboardingChecklistRepository } from './infrastructure/prisma-onboarding-checklist.repository.js';
import { PrismaShopRepository } from './infrastructure/prisma-shop.repository.js';
import { PrismaShopSpaceRepository } from './infrastructure/prisma-space.repository.js';
import { PrismaTeamRepository } from './infrastructure/prisma-team.repository.js';
import { PrismaVerificationCaseRepository } from './infrastructure/prisma-verification-case.repository.js';
import { AdminApplicationsController } from './presentation/admin-applications.controller.js';
import { AdminBrandsController } from './presentation/admin-brands.controller.js';
import { AdminShopsController } from './presentation/admin-shops.controller.js';
import { BrandApplicationController } from './presentation/brand-application.controller.js';
import { BrandsController } from './presentation/brands.controller.js';
import { InvitationsController } from './presentation/invitations.controller.js';
import { NewBrandsController } from './presentation/new-brands.controller.js';
import { PublicApplicationsController } from './presentation/public-applications.controller.js';
import { ShopsController } from './presentation/shops.controller.js';
import { StudioTeamController } from './presentation/studio-team.controller.js';
import { StudioController } from './presentation/studio.controller.js';

@Module({
  imports: [IdentityModule, MediaModule],
  controllers: [
    ShopsController,
    BrandsController,
    NewBrandsController,
    BrandApplicationController,
    PublicApplicationsController,
    StudioController,
    StudioTeamController,
    InvitationsController,
    AdminShopsController,
    AdminApplicationsController,
    AdminBrandsController,
  ],
  providers: [
    ShopsService,
    BrandPublicService,
    BrandDirectoryService,
    BrandApplicationService,
    ShopModerationService,
    ApplicationReviewService,
    Brand360Service,
    OnboardingService,
    ShopAccessService,
    SpaceService,
    TeamService,
    VacationService,
    PrismaShopRepository,
    PrismaShopSpaceRepository,
    PrismaApplicationRepository,
    PrismaApplicationReasonRepository,
    PrismaBrandNoteRepository,
    PrismaOnboardingChecklistRepository,
    PrismaAgreementRepository,
    PrismaVerificationCaseRepository,
    PrismaTeamRepository,
    FakeVerificationProvider,
    { provide: ShopRepository, useExisting: PrismaShopRepository },
    { provide: ShopSpaceRepository, useExisting: PrismaShopSpaceRepository },
    { provide: ApplicationRepository, useExisting: PrismaApplicationRepository },
    { provide: ApplicationReasonRepository, useExisting: PrismaApplicationReasonRepository },
    { provide: BrandNoteRepository, useExisting: PrismaBrandNoteRepository },
    { provide: OnboardingChecklistRepository, useExisting: PrismaOnboardingChecklistRepository },
    { provide: AgreementRepository, useExisting: PrismaAgreementRepository },
    { provide: VerificationCaseRepository, useExisting: PrismaVerificationCaseRepository },
    { provide: TeamRepository, useExisting: PrismaTeamRepository },
    { provide: VerificationProvider, useExisting: FakeVerificationProvider },
  ],
  exports: [ShopsService, BrandPublicService, BrandDirectoryService, ShopAccessService],
})
export class ShopsModule {}
