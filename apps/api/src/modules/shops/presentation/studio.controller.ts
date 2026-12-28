import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  verificationRefreshSchema,
  type VerificationRefreshBody,
} from '../application/dto/onboarding.dto.js';
import { OnboardingService, type OnboardingView } from '../application/onboarding.service.js';

/**
 * Кабинет бренда: онбординг до первой продажи (этап 3.3, `STU-02/03/33`).
 * Доступен владельцу бренда с ролью `SELLER`.
 */
@Controller('studio')
@UseGuards(AuthGuard, RolesGuard)
@Roles('SELLER')
export class StudioController {
  constructor(private readonly onboarding: OnboardingService) {}

  /** Чек-лист с прогрессом, блокерами, договором и статусом верификации. */
  @Get('onboarding')
  get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<OnboardingView> {
    return this.onboarding.getOnboarding(principal.userId);
  }

  /** Принятие версии договора продавца (`STF-05`): повтор идемпотентен. */
  @Post('documents/:version/accept')
  acceptDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('version') version: string,
  ): Promise<OnboardingView> {
    return this.onboarding.acceptDocument(principal.userId, version);
  }

  /** Старт KYC/KYB (`STF-04`): провайдер — заглушка `ST-03` до решения `D-09`. */
  @Post('verification/start')
  startVerification(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<OnboardingView> {
    return this.onboarding.startVerification(principal.userId);
  }

  /** Опрос статуса KYC/KYB: в fake-режиме `manual` действие имитирует решение провайдера. */
  @Post('verification/refresh')
  refreshVerification(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(verificationRefreshSchema)) body: VerificationRefreshBody,
  ): Promise<OnboardingView> {
    return this.onboarding.refreshVerification(principal.userId, body.action);
  }

  /** Отправка на go-live review (`STF-06`): без договора и верификации — `409 ONBOARDING_INCOMPLETE`. */
  @Post('go-live')
  goLive(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<OnboardingView> {
    return this.onboarding.goLive(principal.userId);
  }
}
