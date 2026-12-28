import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import {
  ShopPermission,
  ShopPermissionGuard,
} from '../../../shared/kernel/web/auth/shop-permission.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  BrandApplicationService,
  type MyApplicationView,
  type SubmitApplicationResult,
} from '../application/brand-application.service.js';
import {
  applicationDraftSchema,
  applicationMessageSchema,
  applicationSubmitSchema,
  type ApplicationDraftBody,
  type ApplicationMessageBody,
  type ApplicationSubmitBody,
} from '../application/dto/brand-application.dto.js';
import type { ApplicationMessage, BrandApplicationView } from '../domain/application.entity.js';

/** Заявка бренда v2 (этап 3.1): мастер, подача, отзыв и переписка. Нужен вход. */
@Controller('shops/me/application')
@UseGuards(AuthGuard, ShopPermissionGuard)
export class BrandApplicationController {
  constructor(private readonly applications: BrandApplicationService) {}

  @Get()
  @ShopPermission('BRAND_SPACE', 'READ')
  get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<MyApplicationView> {
    return this.applications.getMyApplication(principal.userId);
  }

  /** Автосохранение черновика: payload неполный, проверяются только форма и размер. */
  @Put('draft')
  @ShopPermission('BRAND_SPACE', 'FULL')
  saveDraft(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(applicationDraftSchema)) body: ApplicationDraftBody,
  ): Promise<BrandApplicationView> {
    return this.applications.saveDraft(principal.userId, body.payload);
  }

  /** Подача: без `payload` берётся сохранённый черновик. */
  @Post('submit')
  @ShopPermission('BRAND_SPACE', 'FULL')
  submit(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(applicationSubmitSchema)) body: ApplicationSubmitBody,
  ): Promise<SubmitApplicationResult> {
    return this.applications.submit(principal.userId, body.payload);
  }

  @Post('withdraw')
  @ShopPermission('BRAND_SPACE', 'FULL')
  withdraw(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<BrandApplicationView> {
    return this.applications.withdraw(principal.userId);
  }

  @Post('messages')
  @ShopPermission('BRAND_SPACE', 'FULL')
  postMessage(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(applicationMessageSchema)) body: ApplicationMessageBody,
  ): Promise<ApplicationMessage> {
    return this.applications.postMessage(principal.userId, body.body);
  }
}
