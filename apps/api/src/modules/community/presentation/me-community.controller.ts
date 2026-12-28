import { Controller, Delete, Get, HttpCode, Param, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import type { ProductListItem } from '../../catalog/index.js';
import { toPublicShop, type PublicShop } from '../../shops/index.js';
import { CommunityService } from '../application/community.service.js';

/** Ответ `GET /api/me/follows`: бренды подписки и их новинки. */
export interface FollowsResponse {
  readonly shops: readonly PublicShop[];
  readonly newProducts: readonly ProductListItem[];
}

/**
 * Личные списки покупателя (этап 8 «Демо v1»): только текущий пользователь,
 * `PUT`/`DELETE` идемпотентны и отвечают `204` без тела.
 */
@Controller('me')
@UseGuards(AuthGuard)
export class MeCommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get('favorites')
  favorites(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<ProductListItem[]> {
    return this.community.listFavorites(principal.userId);
  }

  @Put('favorites/:productId')
  @HttpCode(204)
  async addFavorite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('productId') productId: string,
  ): Promise<void> {
    await this.community.addFavorite(principal.userId, productId);
  }

  @Delete('favorites/:productId')
  @HttpCode(204)
  async removeFavorite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('productId') productId: string,
  ): Promise<void> {
    await this.community.removeFavorite(principal.userId, productId);
  }

  @Get('follows')
  async follows(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<FollowsResponse> {
    const feed = await this.community.getFollows(principal.userId);
    return { shops: feed.shops.map((shop) => toPublicShop(shop)), newProducts: feed.newProducts };
  }

  @Put('follows/:shopId')
  @HttpCode(204)
  async addFollow(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('shopId') shopId: string,
  ): Promise<void> {
    await this.community.addFollow(principal.userId, shopId);
  }

  @Delete('follows/:shopId')
  @HttpCode(204)
  async removeFollow(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('shopId') shopId: string,
  ): Promise<void> {
    await this.community.removeFollow(principal.userId, shopId);
  }
}
