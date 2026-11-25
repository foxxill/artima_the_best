import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { RecommendationService } from '../application/recommendation.service.js';
import type { RecommendationResult } from '../domain/recommendation.entity.js';

/** Персональные рекомендации доступны только вошедшему (MVP §7.8). */
@Controller('recommendations')
@UseGuards(AuthGuard)
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationService) {}

  @Get()
  list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<RecommendationResult> {
    return this.recommendations.getRecommendations(principal.userId);
  }
}