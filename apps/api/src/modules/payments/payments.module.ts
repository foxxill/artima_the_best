import { Global, Module } from '@nestjs/common';
import { OrdersModule, PaymentProvider } from '../orders/index.js';
import { PaymentService } from './application/payment.service.js';
import { PaymentRepository } from './domain/payment.repository.js';
import { FakePaymentProvider } from './infrastructure/fake-payment.provider.js';
import { PrismaPaymentRepository } from './infrastructure/prisma-payment.repository.js';
import { PaymentsController } from './presentation/payments.controller.js';

/**
 * `payments` владеет таблицами `payments.*`; `orders` видит только порт.
 * Глобальный модуль — композиционный корень: адаптер подставляется здесь,
 * а не внутри `orders` (MVP §8.3). Вебхук провайдера меняет статус заказа
 * через публичный контракт `orders` (`OrderService`), а не через его таблицы.
 */
@Global()
@Module({
  imports: [OrdersModule],
  controllers: [PaymentsController],
  providers: [
    FakePaymentProvider,
    { provide: PaymentProvider, useExisting: FakePaymentProvider },
    PrismaPaymentRepository,
    { provide: PaymentRepository, useExisting: PrismaPaymentRepository },
    PaymentService,
  ],
  exports: [PaymentProvider, PaymentService],
})
export class PaymentsModule {}