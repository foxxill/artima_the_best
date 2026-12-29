import { Body, Controller, Headers, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CurrentPrincipalOptional } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import { OptionalAuthGuard } from '../../../shared/kernel/web/auth/optional-auth.guard.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { readGuestCartToken } from '../../../shared/kernel/web/guest-cart.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { hashGuestCartToken, type CartOwner } from '../../cart/index.js';
import {
  CheckoutService,
  type CheckoutActor,
  type CheckoutResponse,
} from '../application/checkout.service.js';
import { checkoutSchema, type CheckoutBody } from '../application/dto/checkout.dto.js';

interface CheckoutRequest {
  cookies?: Record<string, string | undefined>;
}

/**
 * Checkout (этап 6.5, `CRT-06`): доступен и гостю — тогда корзина берётся по
 * cookie `guest_cart`, а `buyerEmail` обязателен. Вошедшему email берётся из аккаунта.
 */
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post()
  @HttpCode(201)
  @UseGuards(OptionalAuthGuard)
  create(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: CheckoutRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(checkoutSchema)) body: CheckoutBody,
  ): Promise<CheckoutResponse> {
    return this.checkout.checkout(actorOf(principal, request, body), idempotencyKey, body);
  }
}

/** Кто оформляет: вошедший покупатель или гость с cookie корзины и email. */
function actorOf(
  principal: AuthenticatedPrincipal | undefined,
  request: CheckoutRequest,
  body: CheckoutBody,
): CheckoutActor {
  if (principal) {
    return {
      userId: principal.userId,
      email: principal.email,
      cartOwner: { kind: 'user', userId: principal.userId },
    };
  }
  const email = body.buyerEmail?.trim().toLowerCase();
  if (!email) {
    throw DomainError.validation(
      'EMAIL_REQUIRED',
      'Укажите email — на него придёт ссылка для отслеживания заказа',
    );
  }
  const token = readGuestCartToken(request);
  const cartOwner: CartOwner | null = token
    ? { kind: 'guest', tokenHash: hashGuestCartToken(token), expiresAt: new Date() }
    : null;
  return { userId: null, email, cartOwner };
}