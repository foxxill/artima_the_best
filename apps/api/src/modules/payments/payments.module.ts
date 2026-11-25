import { Global, Module } from '@nestjs/common';
import { PaymentProvider } from '../orders/index.js';
import { FakePaymentProvider } from './infrastructure/fake-payment.provider.js';

/**
 * `payments` владеет таблицами `payments.*`; `orders` видит только порт.
 * Глобальный модуль — композиционный корень: адаптер подставляется здесь,
 * а не внутри `orders` (MVP §8.3).
 */
@Global()
@Module({
  providers: [
    FakePaymentProvider,
    { provide: PaymentProvider, useExisting: FakePaymentProvider },
  ],
  exports: [PaymentProvider],
})
export class PaymentsModule {}