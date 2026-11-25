import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../kernel/config/index.js';
import { UnitOfWork } from '../kernel/persistence/unit-of-work.js';
import { PrismaService } from './prisma.service.js';
import { PrismaUnitOfWork } from './prisma-unit-of-work.js';

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      useFactory: (config: AppConfig) => new PrismaService(config.DATABASE_URL),
      inject: [APP_CONFIG],
    },
    PrismaUnitOfWork,
    { provide: UnitOfWork, useExisting: PrismaUnitOfWork },
  ],
  exports: [PrismaService, UnitOfWork],
})
export class PrismaModule {}

