import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { SellerCatalogService, type BulkProductResult } from '../application/seller-catalog.service.js';
import {
  adjustStockSchema,
  type AdjustStockBody,
} from '../application/dto/adjust-stock.dto.js';
import {
  bulkProductsSchema,
  type BulkProductsBody,
} from '../application/dto/bulk-products.dto.js';
import {
  scheduleProductSchema,
  type ScheduleProductBody,
} from '../application/dto/schedule-product.dto.js';
import {
  createProductSchema,
  productVisibilitySchema,
  updateProductSchema,
  type CreateProductBody,
  type ProductVisibilityBody,
  type UpdateProductBody,
} from '../application/dto/create-product.dto.js';
import type { ProductVariant, ProductWithVariants } from '../domain/product.entity.js';

@Controller('seller/products')
@UseGuards(AuthGuard, RolesGuard)
@Roles('SELLER')
export class SellerCatalogController {
  constructor(private readonly seller: SellerCatalogService) {}

  @Get()
  list(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<ProductWithVariants[]> {
    return this.seller.listProducts(principal.userId);
  }

  /** Массовые действия (этап 6): пачка до 50 товаров, частичные ошибки — в `failed`. */
  @Post('bulk')
  @HttpCode(200)
  bulk(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(bulkProductsSchema)) body: BulkProductsBody,
  ): Promise<BulkProductResult> {
    return this.seller.bulkUpdate(principal.userId, body);
  }

  /** Копия товара (этап 6): новый черновик без остатка и истории. */
  @Post(':id/duplicate')
  duplicate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ProductWithVariants> {
    return this.seller.duplicateProduct(principal.userId, id);
  }

  /** Расписание публикации (этап 7): только черновик, будущее в пределах 90 дней. */
  @Post(':id/schedule')
  schedule(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(scheduleProductSchema)) body: ScheduleProductBody,
  ): Promise<ProductWithVariants> {
    return this.seller.scheduleProduct(principal.userId, id, body);
  }

  /** Снятие расписания: `204`, отсутствие даты — не ошибка. */
  @Delete(':id/schedule')
  @HttpCode(204)
  async cancelSchedule(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<void> {
    await this.seller.cancelSchedule(principal.userId, id);
  }

  @Post()
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createProductSchema)) body: CreateProductBody,
  ): Promise<ProductWithVariants> {
    return this.seller.createProduct(principal.userId, body);
  }

  @Patch(':id')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: UpdateProductBody,
  ): Promise<ProductWithVariants> {
    return this.seller.updateProduct(principal.userId, id, body);
  }

  @Post(':id/publish')
  publish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ProductWithVariants> {
    return this.seller.publishProduct(principal.userId, id);
  }

  @Post(':id/unpublish')
  unpublish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ProductWithVariants> {
    return this.seller.unpublishProduct(principal.userId, id);
  }

  @Post(':id/archive')
  archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ProductWithVariants> {
    return this.seller.archiveProduct(principal.userId, id);
  }

  @Post(':id/restore')
  restore(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ProductWithVariants> {
    return this.seller.restoreProduct(principal.userId, id);
  }

  @Patch(':id/visibility')
  visibility(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(productVisibilitySchema)) body: ProductVisibilityBody,
  ): Promise<ProductWithVariants> {
    return this.seller.setProductVisibility(principal.userId, id, body.isHidden);
  }

  @Patch(':id/variants/:variantId/stock')
  adjustStock(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Param('variantId') variantId: string,
    @Body(new ZodValidationPipe(adjustStockSchema)) body: AdjustStockBody,
  ): Promise<ProductVariant> {
    return this.seller.adjustStock(principal.userId, id, variantId, body);
  }
}
