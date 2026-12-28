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
import { OrderService } from '../application/order.service.js';
import {
  cancelSchema,
  shipSchema,
  type CancelBody,
  type ShipBody,
} from '../application/dto/checkout.dto.js';
import type { OrderDetails } from '../domain/order.entity.js';

@Controller('seller/orders')
@UseGuards(AuthGuard, RolesGuard, ShopPermissionGuard)
@Roles('SELLER')
export class SellerOrdersController {
  constructor(private readonly orders: OrderService) {}

  @Get()
  @ShopPermission('ORDERS', 'READ')
  list(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<OrderDetails[]> {
    return this.orders.listMyShop(principal.userId);
  }

  @Get(':id')
  @ShopPermission('ORDERS', 'READ')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<OrderDetails> {
    return this.orders.getForSeller(principal.userId, id);
  }

  @Post(':id/ship')
  @ShopPermission('ORDERS', 'FULL')
  ship(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(shipSchema)) body: ShipBody,
  ): Promise<OrderDetails> {
    return this.orders.ship(principal.userId, id, body);
  }

  @Post(':id/cancel')
  @ShopPermission('ORDERS', 'FULL')
  cancel(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelSchema)) body: CancelBody,
  ): Promise<OrderDetails> {
    return this.orders.cancel(principal.userId, id, body);
  }
}