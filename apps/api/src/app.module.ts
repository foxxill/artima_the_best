import { Module } from '@nestjs/common';
import { CartModule } from './modules/cart/index.js';
import { CatalogModule, CatalogPortsModule } from './modules/catalog/index.js';
import { CommunityModule } from './modules/community/index.js';
import { EditorialModule, EditorialPortsModule } from './modules/editorial/index.js';
import { HealthModule } from './modules/health/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { LogisticsModule } from './modules/logistics/index.js';
import { MediaModule } from './modules/media/index.js';
import { NotificationsModule } from './modules/notifications/index.js';
import { OrdersModule, OrdersPortsModule } from './modules/orders/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { ReviewsModule } from './modules/reviews/index.js';
import { SearchModule } from './modules/search/index.js';
import { ShopsModule, ShopsPortsModule } from './modules/shops/index.js';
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
    ShopsPortsModule,
    MediaModule,
    SearchModule,
    CatalogModule,
    CatalogPortsModule,
    CartModule,
    LogisticsModule,
    PaymentsModule,
    OrdersModule,
    OrdersPortsModule,
    EditorialModule,
    EditorialPortsModule,
    CommunityModule,
    ReviewsModule,
    NotificationsModule,
  ],
})
export class AppModule {}
