import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  CheckoutSessionService,
  type CheckoutSessionView,
} from '../application/checkout-session.service.js';
import {
  checkoutContactSchema,
  checkoutPaymentSchema,
  checkoutShippingSchema,
  type CheckoutContactBody,
  type CheckoutPaymentBody,
  type CheckoutShippingBody,
} from '../application/dto/checkout-session.dto.js';

/** Checkout-сессия (этап 6.2, `COM-02…COM-05`): шаги оформления и резерв (6.3). */
@Controller('checkout/session')
@UseGuards(AuthGuard)
export class CheckoutSessionController {
  constructor(private readonly sessions: CheckoutSessionService) {}

  @Post()
  @HttpCode(200)
  open(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<CheckoutSessionView> {
    return this.sessions.open(principal.userId);
  }

  @Patch('contact')
  contact(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(checkoutContactSchema)) body: CheckoutContactBody,
  ): Promise<CheckoutSessionView> {
    return this.sessions
      .currentSession(principal.userId)
      .then((session) => this.sessions.updateContact(principal.userId, session.id, body));
  }

  @Patch('shipping')
  shipping(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(checkoutShippingSchema)) body: CheckoutShippingBody,
  ): Promise<CheckoutSessionView> {
    return this.sessions
      .currentSession(principal.userId)
      .then((session) => this.sessions.updateShipping(principal.userId, session.id, body));
  }

  @Patch('payment')
  payment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(checkoutPaymentSchema)) body: CheckoutPaymentBody,
  ): Promise<CheckoutSessionView> {
    return this.sessions
      .currentSession(principal.userId)
      .then((session) => this.sessions.updatePayment(principal.userId, session.id, body));
  }

  @Get('review')
  review(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<CheckoutSessionView> {
    return this.sessions
      .currentSession(principal.userId)
      .then((session) => this.sessions.review(principal.userId, session.id));
  }

  /** Резерв остатка на время оплаты (этап 6.3, `CRT-04`). */
  @Post('reserve')
  @HttpCode(200)
  reserve(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<CheckoutSessionView> {
    return this.sessions
      .currentSession(principal.userId)
      .then((session) => this.sessions.reserve(principal.userId, session.id));
  }

  @Delete()
  @HttpCode(204)
  async cancel(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    const session = await this.sessions.currentSession(principal.userId);
    await this.sessions.cancel(principal.userId, session.id);
  }
}
