import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  AdminOrderService,
  type AdminOrderList,
} from '../application/admin-order.service.js';
import {
  adminOrdersQuerySchema,
  type AdminOrdersQuery,
} from '../application/dto/admin-orders.dto.js';
import type { OrderDetails } from '../domain/order.entity.js';

/**
 * Заказы площадки в админке (этап 6 «Демо v2»): только чтение, только `ADMIN`.
 * Мутаций статусов и денег здесь нет; контакты покупателя — PII, логируем только id.
 */
@Controller('admin/orders')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN')
@RequireMfa()
export class AdminOrdersController {
  constructor(private readonly orders: AdminOrderService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(adminOrdersQuerySchema)) query: AdminOrdersQuery,
  ): Promise<AdminOrderList> {
    return this.orders.list(query);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<OrderDetails> {
    return this.orders.get(id);
  }
}