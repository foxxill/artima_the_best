import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import {
  CurrentPrincipal,
  CurrentPrincipalOptional,
} from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import { OptionalAuthGuard } from '../../../shared/kernel/web/auth/optional-auth.guard.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import {
  clearGuestCartCookie,
  ensureGuestCartToken,
  guestCartExpiresAt,
  readGuestCartToken,
} from '../../../shared/kernel/web/guest-cart.js';
import type { HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  addCartItemSchema,
  confirmPricesSchema,
  updateCartItemSchema,
  type AddCartItemBody,
  type ConfirmPricesBody,
  type UpdateCartItemBody,
} from '../application/dto/cart.dto.js';
import { CartService } from '../application/cart.service.js';
import type { CartOwner, CartView } from '../domain/cart.entity.js';
import { hashGuestCartToken } from '../domain/guest-cart-token.js';

interface CartRequest {
  cookies?: Record<string, string | undefined>;
}

/**
 * Корзина доступна и гостю (cookie `guest_cart`), и вошедшему (этап 6.1, `CRT-05`).
 * После входа клиент вызывает `POST /api/cart/merge`: гостевая корзина сливается
 * в пользовательскую, дубли суммируются в пределах остатка.
 */
@Controller('cart')
export class CartController {
  constructor(
    private readonly cart: CartService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @UseGuards(OptionalAuthGuard)
  get(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: CartRequest,
  ): Promise<CartView> {
    return this.cart.getCart(readOwner(principal, request));
  }

  @Post('items')
  @HttpCode(200)
  @UseGuards(OptionalAuthGuard)
  add(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: CartRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
    @Body(new ZodValidationPipe(addCartItemSchema)) body: AddCartItemBody,
  ): Promise<CartView> {
    const owner = writeOwner(principal, request, response, this.config);
    return this.cart.addItem(owner, body.variantId, body.qty);
  }

  @Patch('items/:itemId')
  @UseGuards(OptionalAuthGuard)
  update(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: CartRequest,
    @Param('itemId') itemId: string,
    @Body(new ZodValidationPipe(updateCartItemSchema)) body: UpdateCartItemBody,
  ): Promise<CartView> {
    return this.cart.updateQty(readOwner(principal, request), itemId, body.qty);
  }

  @Delete('items/:itemId')
  @UseGuards(OptionalAuthGuard)
  remove(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: CartRequest,
    @Param('itemId') itemId: string,
  ): Promise<CartView> {
    return this.cart.removeItem(readOwner(principal, request), itemId);
  }

  @Delete()
  @HttpCode(204)
  @UseGuards(OptionalAuthGuard)
  clear(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: CartRequest,
  ): Promise<void> {
    return this.cart.clear(readOwner(principal, request));
  }

  /** Подтверждение новых цен (`E-04`): без `itemIds` — все позиции. */
  @Post('confirm-prices')
  @HttpCode(200)
  @UseGuards(OptionalAuthGuard)
  confirmPrices(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: CartRequest,
    @Body(new ZodValidationPipe(confirmPricesSchema)) body: ConfirmPricesBody,
  ): Promise<CartView> {
    return this.cart.confirmPrices(readOwner(principal, request), body.itemIds ?? null);
  }

  /** Слияние гостевой корзины после входа (`CRT-05`): нужен вход. */
  @Post('merge')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  merge(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() request: CartRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
  ): Promise<CartView> {
    const token = readGuestCartToken(request);
    if (token) {
      clearGuestCartCookie(response, this.config);
    }
    return this.cart.mergeGuestCart(principal.userId, token);
  }
}

/** Владелец для чтения и изменения: без входа и без cookie — `null` (пустая корзина). */
function readOwner(
  principal: AuthenticatedPrincipal | undefined,
  request: CartRequest,
): CartOwner | null {
  if (principal) {
    return { kind: 'user', userId: principal.userId };
  }
  const token = readGuestCartToken(request);
  return token
    ? { kind: 'guest', tokenHash: hashGuestCartToken(token), expiresAt: guestCartExpiresAtNow() }
    : null;
}

/** Владелец для добавления: гостю cookie выдаётся, если её ещё нет. */
function writeOwner(
  principal: AuthenticatedPrincipal | undefined,
  request: CartRequest,
  response: HttpResponseLike,
  config: AppConfig,
): CartOwner {
  if (principal) {
    return { kind: 'user', userId: principal.userId };
  }
  const token = ensureGuestCartToken(request, response, config);
  return {
    kind: 'guest',
    tokenHash: hashGuestCartToken(token),
    expiresAt: guestCartExpiresAt(config),
  };
}

/** Срок жизни при чтении не используется: репозиторий смотрит сохранённый `expiresAt`. */
function guestCartExpiresAtNow(): Date {
  return new Date();
}
