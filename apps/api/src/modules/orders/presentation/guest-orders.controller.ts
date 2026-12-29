import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { GuestOrderService } from '../application/guest-order.service.js';
import {
  guestActionSchema,
  type GuestActionBody,
} from '../application/dto/guest-order.dto.js';
import type { OrderStatus } from '../domain/order.entity.js';

/**
 * Действия гостя по заказу (`PUB-28`, этап 6.5): отмена до принятия брендом и
 * сообщение о проблеме. Вход не нужен — доступ подтверждает токен из письма.
 */
@Controller('orders')
export class GuestOrdersController {
  constructor(private readonly guestOrders: GuestOrderService) {}

  @Post(':id/guest-actions')
  @HttpCode(200)
  action(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(guestActionSchema)) body: GuestActionBody,
  ): Promise<{ readonly ok: true; readonly status: OrderStatus }> {
    return this.guestOrders.guestAction(id, body.token, body.action, body.reason ?? null);
  }
}
