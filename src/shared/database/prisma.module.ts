import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../kernel/config/index.js';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      useFactory: (config: AppConfig) => new PrismaService(config.DATABASE_URL),
      inject: [APP_CONFIG],
    },
  ],
  exports: [PrismaService],
})
export class PrismaModule {}

