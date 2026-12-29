import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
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
import { ShopsService } from '../../shops/index.js';
import { LogisticsService } from '../application/logistics.service.js';
import {
  shippingProfileSchema,
  type ShippingProfileBody,
} from '../application/dto/shipping-profile.dto.js';
import type { ShippingProfileRecord } from '../domain/shipping.entity.js';

/** Профиль доставки бренда (этап 6.2): методы, тарифы, сроки и зоны РФ. */
@Controller('studio/shipping')
@UseGuards(AuthGuard, RolesGuard, ShopPermissionGuard)
@Roles('SELLER')
export class StudioShippingController {
  constructor(
    private readonly logistics: LogisticsService,
    private readonly shops: ShopsService,
  ) {}

  @Get()
  @ShopPermission('ORDERS', 'READ')
  async getProfile(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<ShippingProfileRecord | null> {
    const shop = await this.shops.getMyShop(principal.userId);
    return this.logistics.getProfile(shop.id);
  }

  @Put()
  @ShopPermission('ORDERS', 'FULL')
  async saveProfile(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(shippingProfileSchema)) body: ShippingProfileBody,
  ): Promise<ShippingProfileRecord> {
    const shop = await this.shops.getMyShop(principal.userId);
    return this.logistics.saveProfile(shop.id, {
      handlingDays: body.handlingDays,
      freeFromMinor: body.freeFromMinor ?? null,
      minOrderMinor: body.minOrderMinor ?? null,
      isActive: body.isActive,
      methods: body.methods.map((method) => ({
        code: method.code,
        name: method.name,
        kind: method.kind,
        tariffKind: method.tariffKind,
        tariffMinor: method.tariffMinor,
        freeFromMinor: method.freeFromMinor ?? null,
        minDays: method.minDays,
        maxDays: method.maxDays,
        zones: method.zones,
        isActive: method.isActive,
      })),
    });
  }
}
