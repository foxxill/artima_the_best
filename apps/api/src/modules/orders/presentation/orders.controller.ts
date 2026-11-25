import { Body, Controller, Get, Headers, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { OrderService, type PayResponse } from '../application/order.service.js';
import {
  cancelSchema,
  paySchema,
  type CancelBody,
  type PayBody,
} from '../application/dto/checkout.dto.js';
import type { OrderDetails } from '../domain/order.entity.js';

@Controller('orders')
@UseGuards(AuthGuard)
export class OrdersController {
  constructor(private readonly orders: OrderService) {}

  @Get()
  list(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<OrderDetails[]> {
    return this.orders.listMy(principal.userId);
  }

  @Get(':id')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<OrderDetails> {
    return this.orders.getForUser(principal.userId, id);
  }

  @Post(':id/pay')
  pay(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(paySchema)) body: PayBody,
  ): Promise<PayResponse> {
    return this.orders.pay(principal.userId, id, idempotencyKey, body);
  }

  @Post(':id/complete')
  complete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<OrderDetails> {
    return this.orders.complete(principal.userId, id);
  }

  @Post(':id/cancel')
  cancel(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelSchema)) body: CancelBody,
  ): Promise<OrderDetails> {
    return this.orders.cancel(principal.userId, id, body);
  }
}