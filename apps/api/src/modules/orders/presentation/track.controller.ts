import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  GuestOrderService,
  type TrackLinkResult,
  type TrackedOrdersView,
} from '../application/guest-order.service.js';
import {
  trackRequestSchema,
  type TrackRequestBody,
} from '../application/dto/guest-order.dto.js';

/**
 * Гостевое отслеживание заказа (`PUB-28`, `ORD-05`, этап 6.5): вход без пароля —
 * email и номер заказа, дальше доступ по magic-link из письма.
 */
@Controller('track')
export class TrackController {
  constructor(private readonly guestOrders: GuestOrderService) {}

  @Post('orders')
  @HttpCode(200)
  request(
    @Body(new ZodValidationPipe(trackRequestSchema)) body: TrackRequestBody,
  ): Promise<TrackLinkResult> {
    return this.guestOrders.requestTrackLink(body.email, body.orderNumber);
  }

  @Get('orders/:token')
  view(@Param('token') token: string): Promise<TrackedOrdersView> {
    return this.guestOrders.viewByToken(token);
  }
}
