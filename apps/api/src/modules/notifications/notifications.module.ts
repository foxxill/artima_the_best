import { Global, Module } from '@nestjs/common';
import { APP_CONFIG } from '../../shared/kernel/config/index.js';
import { NotificationQueue } from '../../shared/kernel/notifications/notification-queue.port.js';
import { CatalogModule } from '../catalog/index.js';
import { CommunityModule } from '../community/index.js';
import { OrdersModule } from '../orders/index.js';
import { NotificationOutboxWorker } from './application/notification-outbox.worker.js';
import { NotificationQueueService } from './application/notification-queue.service.js';
import { NotificationService } from './application/notification.service.js';
import { NotificationOutboxRepository } from './domain/notification-outbox.repository.js';
import { NotificationRepository } from './domain/notification.repository.js';
import { MailSender } from './domain/ports/mail-sender.port.js';
import { createMailSender } from './infrastructure/mail-sender.factory.js';
import { PrismaNotificationOutboxRepository } from './infrastructure/prisma-notification-outbox.repository.js';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository.js';
import { MeNotificationsController } from './presentation/me-notifications.controller.js';

/**
 * Уведомления: лента событий на чтении (ADR-0004) и транзакционные письма через outbox
 * (этап 0.4, ADR-0010). `@Global()` нужен порту `NotificationQueue`: его инжектят модули
 * (`identity`, позже `orders`), а импорт самого `notifications` дал бы цикл — модуль
 * читает `orders`, `catalog`, `community`.
 *
 * `MailSender` доступен только внутри модуля: прямых отправок из сервисов быть не должно.
 */
@Global()
@Module({
  imports: [CatalogModule, CommunityModule, OrdersModule],
  controllers: [MeNotificationsController],
  providers: [
    NotificationService,
    NotificationQueueService,
    NotificationOutboxWorker,
    PrismaNotificationRepository,
    PrismaNotificationOutboxRepository,
    { provide: NotificationRepository, useExisting: PrismaNotificationRepository },
    { provide: NotificationOutboxRepository, useExisting: PrismaNotificationOutboxRepository },
    { provide: NotificationQueue, useExisting: NotificationQueueService },
    { provide: MailSender, inject: [APP_CONFIG], useFactory: createMailSender },
  ],
  exports: [NotificationService, NotificationQueue],
})
export class NotificationsModule {}


