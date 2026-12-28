import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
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
import { SellerCatalogService, type BulkProductResult, type SellerProductView } from '../application/seller-catalog.service.js';
import { ProductReviewService, type ProductReviewResult } from '../application/product-review.service.js';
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
import type { ProductVariant } from '../domain/product.entity.js';

@Controller('seller/products')
@UseGuards(AuthGuard, RolesGuard, ShopPermissionGuard)
@Roles('SELLER')
export class SellerCatalogController {
  constructor(
    private readonly seller: SellerCatalogService,
    private readonly review: ProductReviewService,
  ) {}

  @Get()
  @ShopPermission('CATALOG', 'READ')
  list(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<SellerProductView[]> {
    return this.seller.listProducts(principal.userId);
  }

  /** Массовые действия (этап 6): пачка до 50 товаров, частичные ошибки — в `failed`. */
  @Post('bulk')
  @HttpCode(200)
  @ShopPermission('CATALOG', 'FULL')
  bulk(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(bulkProductsSchema)) body: BulkProductsBody,
  ): Promise<BulkProductResult> {
    return this.seller.bulkUpdate(principal.userId, body);
  }

  /** Копия товара (этап 6): новый черновик без остатка и истории. */
  @Post(':id/duplicate')
  @ShopPermission('CATALOG', 'FULL')
  duplicate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<SellerProductView> {
    return this.seller.duplicateProduct(principal.userId, id);
  }

  /** Расписание публикации (этап 7): только черновик, будущее в пределах 90 дней. */
  @Post(':id/schedule')
  @ShopPermission('CATALOG', 'FULL')
  schedule(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(scheduleProductSchema)) body: ScheduleProductBody,
  ): Promise<SellerProductView> {
    return this.seller.scheduleProduct(principal.userId, id, body);
  }

  /** Снятие расписания: `204`, отсутствие даты — не ошибка. */
  @Delete(':id/schedule')
  @HttpCode(204)
  @ShopPermission('CATALOG', 'FULL')
  async cancelSchedule(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<void> {
    await this.seller.cancelSchedule(principal.userId, id);
  }

  @Post()
  @ShopPermission('CATALOG', 'FULL')
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createProductSchema)) body: CreateProductBody,
  ): Promise<SellerProductView> {
    return this.seller.createProduct(principal.userId, body);
  }

  @Patch(':id')
  @ShopPermission('CATALOG', 'FULL')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: UpdateProductBody,
  ): Promise<SellerProductView> {
    return this.seller.updateProduct(principal.userId, id, body);
  }

  /** Автопроверка карточки (этап 2.2): `AUTO_REVIEW` или `CHANGES_REQUESTED`, статус не меняется. */
  @Post(':id/submit')
  @ShopPermission('CATALOG', 'FULL')
  submit(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<ProductReviewResult> {
    return this.review.submit(principal.userId, id);
  }

  @Post(':id/publish')
  @ShopPermission('CATALOG', 'FULL')
  publish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<SellerProductView> {
    return this.seller.publishProduct(principal.userId, id);
  }

  @Post(':id/unpublish')
  @ShopPermission('CATALOG', 'FULL')
  unpublish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<SellerProductView> {
    return this.seller.unpublishProduct(principal.userId, id);
  }

  @Post(':id/archive')
  @ShopPermission('CATALOG', 'FULL')
  archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<SellerProductView> {
    return this.seller.archiveProduct(principal.userId, id);
  }

  @Post(':id/restore')
  @ShopPermission('CATALOG', 'FULL')
  restore(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<SellerProductView> {
    return this.seller.restoreProduct(principal.userId, id);
  }

  /** Удаление черновика (этап 2.5): `204`; товар с заказами — `409 PRODUCT_HAS_ORDERS`. */
  @Delete(':id')
  @HttpCode(204)
  @ShopPermission('CATALOG', 'FULL')
  async remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<void> {
    await this.seller.deleteProduct(principal.userId, id);
  }

  @Patch(':id/visibility')
  @ShopPermission('CATALOG', 'FULL')
  visibility(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(productVisibilitySchema)) body: ProductVisibilityBody,
  ): Promise<SellerProductView> {
    return this.seller.setProductVisibility(principal.userId, id, body.isHidden);
  }

  @Patch(':id/variants/:variantId/stock')
  @ShopPermission('CATALOG', 'FULL')
  adjustStock(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Param('variantId') variantId: string,
    @Body(new ZodValidationPipe(adjustStockSchema)) body: AdjustStockBody,
  ): Promise<ProductVariant> {
    return this.seller.adjustStock(principal.userId, id, variantId, body);
  }
}
