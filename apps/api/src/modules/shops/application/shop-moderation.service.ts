import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import { AuthService } from '../../identity/index.js';
import {
  APPLICATION_DECISION_ACTIONS,
  BrandApplicationService,
  type ApplicationDecisionAction,
} from './brand-application.service.js';
import type { ShopDecisionBody } from './dto/brand-application.dto.js';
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

/** Допуск брендов: очередь заявок и решения куратора (этап 3.1 — машина заявки). */
@Injectable()
export class ShopModerationService {
  constructor(
    private readonly shops: ShopRepository,
    private readonly applications: BrandApplicationService,
    private readonly identity: AuthService,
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
   * Решение куратора: статус бренда и стадия заявки меняются одной транзакцией.
   * `SUSPEND`/`REINSTATE`/`RECHECK` относятся только к жизненному циклу бренда.
   */
  async decide(adminUserId: string, shopId: string, body: ShopDecisionBody): Promise<ShopReview> {
    const shop = await this.findShop(shopId);
    this.assertNotOwnShop(adminUserId, shop);

    const next = nextShopStatus(shop.status, body.action);
    const internalReason = body.internalReason ?? null;
    const publicMessage = body.publicMessage ?? null;
    assertModerationNotes(body.action, { internalReason, publicMessage });

    const decisionAction = toApplicationDecision(body.action);

    await this.uow.run(async (tx) => {
      await this.shops.transition(
        {
          shopId: shop.id,
          from: shop.status,
          to: next,
          action: body.action,
          internalReason,
          publicMessage,
          actorUserId: adminUserId,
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
    });

    return this.getForReview(adminUserId, shopId);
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
