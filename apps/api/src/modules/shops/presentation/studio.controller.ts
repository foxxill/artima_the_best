import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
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
  verificationRefreshSchema,
  type VerificationRefreshBody,
} from '../application/dto/onboarding.dto.js';
import { setVacationSchema, type SetVacationBody } from '../application/dto/vacation.dto.js';
import { OnboardingService, type OnboardingView } from '../application/onboarding.service.js';
import { TeamService, type ShopAccessView } from '../application/team.service.js';
import {
  VacationService,
  type CloseRequestView,
  type VacationStateView,
} from '../application/vacation.service.js';

/**
 * Кабинет бренда: онбординг до первой продажи (этап 3.3, `STU-02/03/33`), права
 * команды (этап 3.4) и отпуск/закрытие (этап 3.6). Доступен участникам бренда с
 * ролью `SELLER`; что именно можно делать — решает матрица PRODUCT_MAP §4.10
 * через `ShopPermissionGuard`.
 */
@Controller('studio')
@UseGuards(AuthGuard, RolesGuard, ShopPermissionGuard)
@Roles('SELLER')
export class StudioController {
  constructor(
    private readonly onboarding: OnboardingService,
    private readonly team: TeamService,
    private readonly vacationService: VacationService,
  ) {}

  /** Роль и карта прав текущего участника: по ним UI скрывает недоступные разделы. */
  @Get('access')
  access(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<ShopAccessView> {
    return this.team.getAccess(principal.userId);
  }

  /** Чек-лист с прогрессом, блокерами, договором и статусом верификации. */
  @Get('onboarding')
  @ShopPermission('BRAND_SPACE', 'READ')
  get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<OnboardingView> {
    return this.onboarding.getOnboarding(principal.userId);
  }

  /** Принятие версии договора продавца (`STF-05`): повтор идемпотентен, только владелец. */
  @Post('documents/:version/accept')
  @ShopPermission('AGREEMENT', 'FULL')
  acceptDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('version') version: string,
  ): Promise<OnboardingView> {
    return this.onboarding.acceptDocument(principal.userId, version);
  }

  /** Старт KYC/KYB (`STF-04`): провайдер — заглушка `ST-03` до решения `D-09`. */
  @Post('verification/start')
  @ShopPermission('BRAND_SPACE', 'FULL')
  startVerification(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<OnboardingView> {
    return this.onboarding.startVerification(principal.userId);
  }

  /** Опрос статуса KYC/KYB: в fake-режиме `manual` действие имитирует решение провайдера. */
  @Post('verification/refresh')
  @ShopPermission('BRAND_SPACE', 'FULL')
  refreshVerification(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(verificationRefreshSchema)) body: VerificationRefreshBody,
  ): Promise<OnboardingView> {
    return this.onboarding.refreshVerification(principal.userId, body.action);
  }

  /** Отправка на go-live review (`STF-06`): без договора и верификации — `409 ONBOARDING_INCOMPLETE`. */
  @Post('go-live')
  @ShopPermission('AGREEMENT', 'FULL')
  goLive(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<OnboardingView> {
    return this.onboarding.goLive(principal.userId);
  }

  /** Отпуск бренда (`STF-59`, `STU-21`): включить/запланировать или выключить. */
  @Post('vacation')
  @ShopPermission('BRAND_SPACE', 'FULL')
  setVacation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(setVacationSchema)) body: SetVacationBody,
  ): Promise<VacationStateView> {
    return this.vacationService.applyVacation(principal.userId, body);
  }

  /**
   * Запрос закрытия бренда (`STF-66`, `E-08`): только владелец. Новые заказы
   * блокируются сразу, `CLOSED` — когда открытых заказов не останется.
   */
  @Post('close-request')
  @ShopPermission('AGREEMENT', 'FULL')
  closeRequest(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<CloseRequestView> {
    return this.vacationService.requestClose(principal.userId);
  }
}
