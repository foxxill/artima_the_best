import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { CommunityModule } from '../community/index.js';
import { OrdersModule } from '../orders/index.js';
import { NotificationService } from './application/notification.service.js';
import { NotificationRepository } from './domain/notification.repository.js';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository.js';
import { MeNotificationsController } from './presentation/me-notifications.controller.js';

/**
 * Уведомления v1 (этап 4 «Кабинеты v1»): собственной ленты в БД нет — модуль собирает
 * события через публичные порты `catalog`/`community`/`orders` (ADR-0004). Воркера нет.
 */
@Module({
  imports: [CatalogModule, CommunityModule, OrdersModule],
  controllers: [MeNotificationsController],
  providers: [
    NotificationService,
    PrismaNotificationRepository,
    { provide: NotificationRepository, useExisting: PrismaNotificationRepository },
  ],
  exports: [NotificationService],
})
export class NotificationsModule {}
