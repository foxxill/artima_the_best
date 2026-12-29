import { Module } from '@nestjs/common';
import { ShopsModule } from '../shops/index.js';
import { LogisticsService } from './application/logistics.service.js';
import { ShippingRepository } from './domain/shipping.repository.js';
import { PrismaShippingRepository } from './infrastructure/prisma-shipping.repository.js';
import { StudioShippingController } from './presentation/studio-shipping.controller.js';

/** Доставка по брендам и налоги (этап 6.2, схема `logistics`). */
@Module({
  imports: [ShopsModule],
  controllers: [StudioShippingController],
  providers: [
    LogisticsService,
    PrismaShippingRepository,
    { provide: ShippingRepository, useExisting: PrismaShippingRepository },
  ],
  exports: [LogisticsService],
})
export class LogisticsModule {}
