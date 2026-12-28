import { Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import { AuthService } from '../../identity/index.js';
import {
  APPLICATION_DECISION_ACTIONS,
  APPLICATION_DECISION_EVENT,
  BrandApplicationService,
  type ApplicationDecisionAction,
} from './brand-application.service.js';
import type { ShopDecisionBody } from './dto/brand-application.dto.js';
import type { ApplicationChecklist } from '../domain/application-checklist.js';
import type { BrandApplicationView } from '../domain/application.entity.js';
import { APPLICATION_DECISION_TITLES } from '../domain/application-stage.js';
import { createOnboardingSteps } from '../domain/onboarding-checklist.js';
import { OnboardingChecklistRepository } from '../domain/onboarding-checklist.repository.js';
import { assertModerationNotes, nextShopStatus } from '../domain/shop-moderation.js';
import type { Shop, ShopReview, ShopStatus, ShopWithApplication } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';

/** Владелец бренда в очереди модерации: email подтягивается из `identity`. */
export interface BrandOwnerSummary {
  readonly userId: string;
  readonly email: string | null;
}

export interface ModerationQueueItem extends ShopWithApplication {
  readonly owner: BrandOwnerSummary;
}

/**
 * Решение куратора: поля старого эндпоинта `/api/admin/shops/:id/decision` плюс
 * причина из словаря и чек-лист критериев (этап 3.2, `ADM-03`).
 */
export interface ShopDecisionInput {
  readonly action: ShopDecisionBody['action'];
  readonly internalReason?: string;
  readonly publicMessage?: string;
  readonly reapplyAfterDays?: number;
  readonly reasonCode?: string;
  readonly checklist?: ApplicationChecklist;
}

/** Допуск брендов: очередь заявок и решения куратора (этапы 3.1–3.2). */
@Injectable()
export class ShopModerationService {
  private readonly logger = new Logger(ShopModerationService.name);

  constructor(
    private readonly shops: ShopRepository,
    private readonly applications: BrandApplicationService,
    private readonly identity: AuthService,
    private readonly onboarding: OnboardingChecklistRepository,
    private readonly notifications: NotificationQueue,
    private readonly uow: UnitOfWork,
  ) {}

  /** Очередь модерации: по умолчанию бренды, ожидающие решения. */
  async queue(status: ShopStatus = 'PENDING_REVIEW'): Promise<ModerationQueueItem[]> {
    const rows = await this.shops.listByStatus(status);
    const emails = new Map<string, string | null>();
    for (const row of rows) {
      if (!emails.has(row.shop.ownerUserId)) {
        const account = await this.identity.getAccount(row.shop.ownerUserId);
        emails.set(row.shop.ownerUserId, account?.email ?? null);
      }
    }
    return rows.map((row) => ({
      ...row,
      owner: { userId: row.shop.ownerUserId, email: emails.get(row.shop.ownerUserId) ?? null },
    }));
  }

  async getForReview(adminUserId: string, shopId: string): Promise<ShopReview> {
    const shop = await this.findShop(shopId);
    this.assertNotOwnShop(adminUserId, shop);
    const application = await this.applications.getForShop(shopId);
    const events = await this.shops.listModerationEvents(shopId);
    return { shop, application, events };
  }

  /**
   * Решение куратора: статус бренда, стадия заявки, онбординг-чек-лист (на `APPROVE`)
   * и письмо о решении (этап 3.2) меняются одной транзакцией.
   * `SUSPEND`/`REINSTATE`/`RECHECK` относятся только к жизненному циклу бренда.
   */
  async decide(adminUserId: string, shopId: string, body: ShopDecisionInput): Promise<ShopReview> {
    const shop = await this.findShop(shopId);
    this.assertNotOwnShop(adminUserId, shop);

    const next = nextShopStatus(shop.status, body.action);
    const internalReason = body.internalReason ?? null;
    const publicMessage = body.publicMessage ?? null;
    const reasonCode = body.reasonCode ?? null;
    assertModerationNotes(body.action, { internalReason, publicMessage, reasonCode });

    const decisionAction = toApplicationDecision(body.action);
    const application = decisionAction ? await this.applications.getForShop(shopId) : null;
    if (decisionAction && !application) {
      throw DomainError.notFound('APPLICATION_NOT_FOUND', 'У бренда нет активной заявки');
    }
    const decidedAt = new Date();

    await this.uow.run(async (tx) => {
      await this.shops.transition(
        {
          shopId: shop.id,
          from: shop.status,
          to: next,
          action: body.action,
          internalReason,
          publicMessage,
          reasonCode,
          checklist: body.checklist ?? null,
          actorUserId: adminUserId,
          // Дата допуска (`CAT-14`, этап 4.5): «новые бренды» — одобренные за 90 дней.
          patch: body.action === 'APPROVE' ? { approvedAt: decidedAt } : {},
        },
        tx,
      );
      if (decisionAction) {
        await this.applications.applyDecision(
          shop,
          {
            action: decisionAction,
            publicMessage,
            reapplyAfterDays: body.reapplyAfterDays,
            actorUserId: adminUserId,
          },
          tx,
        );
      }
      if (body.action === 'APPROVE') {
        // Онбординг-чек-лист (STU-02): создаётся один раз, повторное одобрение его не сбрасывает.
        await this.onboarding.createIfMissing(shop.id, createOnboardingSteps(), tx);
      }
      if (decisionAction && application) {
        await this.enqueueDecisionEmail(
          shop,
          application,
          decisionAction,
          publicMessage,
          decidedAt,
          tx,
        );
      }
    });

    return this.getForReview(adminUserId, shopId);
  }

  /** Письмо о решении по заявке (этап 3.2): публичное сообщение куратора в шаблоне. */
  private async enqueueDecisionEmail(
    shop: Shop,
    application: BrandApplicationView,
    action: ApplicationDecisionAction,
    publicMessage: string | null,
    decidedAt: Date,
    tx: DbTransaction,
  ): Promise<void> {
    const email =
      application.contactEmail ?? (await this.identity.getAccount(shop.ownerUserId))?.email ?? null;
    if (!email) {
      this.logger.warn(`Письмо о решении по заявке ${application.id} не отправлено: нет email`);
      return;
    }
    const contact = (application.submittedPayload?.contact ?? {}) as { name?: unknown };
    const displayName =
      typeof contact.name === 'string' && contact.name.trim().length > 0
        ? contact.name
        : shop.name;
    try {
      await this.notifications.enqueue(
        {
          eventType: APPLICATION_DECISION_EVENT,
          recipientUserId: shop.ownerUserId,
          recipientEmail: email,
          data: {
            displayName,
            brandName: application.brandName ?? shop.name,
            decisionTitle: APPLICATION_DECISION_TITLES[action],
            publicMessage: publicMessage ?? '',
            link: '/seller',
          },
          // Ключ привязан к решению: повтор запроса не создаст второе письмо.
          idempotencyKey: `${APPLICATION_DECISION_EVENT}:${application.id}:${decidedAt.getTime()}`,
        },
        tx,
      );
    } catch (error) {
      this.logger.warn(
        `Не удалось поставить письмо о решении по заявке ${application.id}: ${String(error)}`,
      );
    }
  }

  private async findShop(shopId: string): Promise<Shop> {
    const [shop] = await this.shops.findByIds([shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    return shop;
  }

  private assertNotOwnShop(adminUserId: string, shop: Shop): void {
    if (shop.ownerUserId === adminUserId) {
      throw DomainError.forbidden('OWN_SHOP_MODERATION', 'Нельзя модерировать свой бренд');
    }
  }
}

function toApplicationDecision(
  action: ShopDecisionBody['action'],
): ApplicationDecisionAction | null {
  return (APPLICATION_DECISION_ACTIONS as readonly string[]).includes(action)
    ? (action as ApplicationDecisionAction)
    : null;
}
