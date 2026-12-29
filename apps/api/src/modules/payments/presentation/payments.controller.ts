import { Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import type { HttpRequestLike } from '../../../shared/kernel/web/http-types.js';
import {
  PaymentService,
  type PaymentWebhookResult,
} from '../application/payment.service.js';
import type { PaymentStatusView } from '../domain/payment.entity.js';

/** Минимум от запроса для вебхука: заголовки подписи и сырое тело (`rawBody: true`). */
interface WebhookRequest extends HttpRequestLike {
  rawBody?: Buffer | string;
  body?: unknown;
}

/**
 * Платежи (этап 6.4): вебхук провайдера и статус платежа. Вебхук без входа —
 * его авторизует подпись (`401 WEBHOOK_SIGNATURE_INVALID`).
 */
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentService) {}

  @Post('webhook')
  @HttpCode(200)
  webhook(@Req() request: WebhookRequest): Promise<PaymentWebhookResult> {
    return this.payments.handleWebhook({
      headers: request.headers,
      rawBody: rawBodyOf(request),
    });
  }

  @Get(':id/status')
  @UseGuards(AuthGuard)
  status(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<PaymentStatusView> {
    return this.payments.getStatus(id, principal.userId);
  }
}

/**
 * Сырое тело запроса: подпись считается по нему. Если `rawBody` не включён
 * (например, в старом тесте), берём сериализованный `body` — подпись тогда
 * считается по тому же представлению, что видит обработчик.
 */
function rawBodyOf(request: WebhookRequest): string {
  if (typeof request.rawBody === 'string') {
    return request.rawBody;
  }
  if (Buffer.isBuffer(request.rawBody)) {
    return request.rawBody.toString('utf8');
  }
  return JSON.stringify(request.body ?? {});
}
