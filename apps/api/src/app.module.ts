import { Module } from '@nestjs/common';
import { CatalogModule } from './modules/catalog/index.js';
import { HealthModule } from './modules/health/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { ShopsModule } from './modules/shops/index.js';
import { UsersModule } from './modules/users/index.js';
import { PrismaModule } from './shared/database/prisma.module.js';
import { AppConfigModule } from './shared/kernel/config/index.js';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    HealthModule,
    UsersModule,
    IdentityModule,
    ShopsModule,
    CatalogModule,
  ],
})
export class AppModule {}
