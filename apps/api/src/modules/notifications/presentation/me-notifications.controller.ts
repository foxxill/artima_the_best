import { Body, Controller, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  updateNotificationPreferencesSchema,
  type UpdateNotificationPreferencesBody,
} from '../application/dto/notification.dto.js';
import {
  NotificationService,
  type NotificationFeed,
  type NotificationPreferencesView,
} from '../application/notification.service.js';

/**
 * Уведомления текущего пользователя (этап 4 «Кабинеты v1»): лента покупателя и бренда
 * строится только по его данным. `GET` не меняет `lastSeenAt`: счётчик обнуляет
 * отдельный `POST /seen`, иначе колокольчик гас бы сам при каждом обновлении страницы.
 */
@Controller('me/notifications')
@UseGuards(AuthGuard)
export class MeNotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  feed(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<NotificationFeed> {
    return this.notifications.getFeed(principal.userId);
  }

  /**
   * Настройки отдельным маршрутом (ADR-0010, этап 0.4): переключатели ленты и канальные
   * настройки писем. `GET /me/notifications` отдаёт их же внутри ленты — контракт сохранён.
   */
  @Get('preferences')
  preferences(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<NotificationPreferencesView> {
    return this.notifications.getPreferences(principal.userId);
  }

  @Post('seen')
  @HttpCode(204)
  async markSeen(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.notifications.markSeen(principal.userId);
  }

  @Patch('preferences')
  updatePreferences(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateNotificationPreferencesSchema))
    body: UpdateNotificationPreferencesBody,
  ): Promise<NotificationPreferencesView> {
    return this.notifications.updatePreferences(principal.userId, body);
  }
}
