import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  addCartItemSchema,
  updateCartItemSchema,
  type AddCartItemBody,
  type UpdateCartItemBody,
} from '../application/dto/cart.dto.js';
import { CartService } from '../application/cart.service.js';
import type { CartView } from '../domain/cart.entity.js';

/** Корзина доступна только вошедшему пользователю (MVP §1: без localStorage-слияния). */
@Controller('cart')
@UseGuards(AuthGuard)
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<CartView> {
    return this.cart.getCart(principal.userId);
  }

  @Post('items')
  @HttpCode(200)
  add(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(addCartItemSchema)) body: AddCartItemBody,
  ): Promise<CartView> {
    return this.cart.addItem(principal.userId, body.variantId, body.qty);
  }

  @Patch('items/:itemId')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('itemId') itemId: string,
    @Body(new ZodValidationPipe(updateCartItemSchema)) body: UpdateCartItemBody,
  ): Promise<CartView> {
    return this.cart.updateQty(principal.userId, itemId, body.qty);
  }

  @Delete('items/:itemId')
  remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('itemId') itemId: string,
  ): Promise<CartView> {
    return this.cart.removeItem(principal.userId, itemId);
  }

  @Delete()
  @HttpCode(204)
  clear(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    return this.cart.clear(principal.userId);
  }
}