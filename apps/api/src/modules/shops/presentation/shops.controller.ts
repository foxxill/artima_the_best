import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import type { HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { setAuthCookie, type AuthUser } from '../../identity/index.js';
import {
  brandApplicationSchema,
  type BrandApplicationBody,
} from '../application/dto/brand-application.dto.js';
import {
  createShopSchema,
  updateShopSchema,
  type CreateShopBody,
  type UpdateShopBody,
} from '../application/dto/shop.dto.js';
import {
  ShopModerationService,
  type MyApplicationView,
  type SubmitApplicationResult,
} from '../application/shop-moderation.service.js';
import { ShopsService } from '../application/shops.service.js';
import type { Shop } from '../domain/shop.entity.js';
import { toPublicShop, type PublicShop } from './public-shop.js';

export interface CreateShopResponse {
  readonly shop: Shop;
  readonly user: AuthUser;
}

@Controller('shops')
export class ShopsController {
  constructor(
    private readonly shops: ShopsService,
    private readonly moderation: ShopModerationService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post()
  @UseGuards(AuthGuard)
  async create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createShopSchema)) body: CreateShopBody,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<CreateShopResponse> {
    const result = await this.shops.createShop(principal.userId, body);
    if (!result.ok) {
      throw result.error;
    }

    setAuthCookie(response, result.value.token, this.config);
    return { shop: result.value.shop, user: result.value.user };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<Shop> {
    // Само-чтение, роль не требуется: `404` означает «мастерской ещё нет» (MVP §7.8).
    // Иначе каждый клиент обязан сам сверять роли, чтобы отличить это от `403`.
    return this.shops.getMyShop(principal.userId);
  }

  @Get('me/application')
  @UseGuards(AuthGuard)
  myApplication(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<MyApplicationView> {
    return this.moderation.getMyApplication(principal.userId);
  }

  @Post('me/application')
  @UseGuards(AuthGuard)
  submitApplication(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(brandApplicationSchema)) body: BrandApplicationBody,
  ): Promise<SubmitApplicationResult> {
    return this.moderation.submit(principal.userId, body);
  }

  @Patch('me')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('SELLER')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateShopSchema)) body: UpdateShopBody,
  ): Promise<Shop> {
    return this.shops.updateMyShop(principal.userId, body);
  }

  /**
   * Публичный список брендов: только активные и не скрытые, по имени.
   * Маршрут объявлен **до** `@Get(':slug')`, иначе `:slug` перехватит `/shops`.
   */
  @Get()
  async list(): Promise<PublicShop[]> {
    return (await this.shops.listPublicShops()).map(toPublicShop);
  }

  /** Публичная витрина: отдаём только `PublicShop`, без владельца и контактов. */
  @Get(':slug')
  async bySlug(@Param('slug') slug: string): Promise<PublicShop> {
    return toPublicShop(await this.shops.getShopBySlug(slug));
  }
}
