import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  productModerationQuerySchema,
  productModerationSchema,
  type ProductModerationBody,
  type ProductModerationQuery,
} from '../application/dto/product-moderation.dto.js';
import {
  ProductModerationService,
  type ModerationProductItem,
  type ProductReview,
} from '../application/product-moderation.service.js';

/** Модерация товаров: список, карточка и решения. Доступна `ADMIN` и `MODERATOR`. */
@Controller('admin/products')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'MODERATOR')
@RequireMfa()
export class AdminProductsController {
  constructor(private readonly moderation: ProductModerationService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(productModerationQuerySchema)) query: ProductModerationQuery,
  ): Promise<ModerationProductItem[]> {
    return this.moderation.list(query);
  }

  @Get(':id')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ProductReview> {
    return this.moderation.getForReview(principal.userId, id);
  }

  @Post(':id/hide')
  hide(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(productModerationSchema)) body: ProductModerationBody,
  ): Promise<ProductReview> {
    return this.moderation.hide(principal.userId, id, body);
  }

  @Post(':id/restore')
  restore(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(productModerationSchema)) body: ProductModerationBody,
  ): Promise<ProductReview> {
    return this.moderation.restore(principal.userId, id, body);
  }
}
