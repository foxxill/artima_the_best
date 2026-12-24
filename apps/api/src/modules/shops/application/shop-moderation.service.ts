import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import { AuthService } from '../../identity/index.js';
import type { BrandApplicationBody, ShopDecisionBody } from './dto/brand-application.dto.js';
import { assertModerationNotes, nextShopStatus } from '../domain/shop-moderation.js';
import type {
  BrandApplication,
  Shop,
  ShopReview,
  ShopStatus,
  ShopWithApplication,
} from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { ShopsService } from './shops.service.js';

export interface MyApplicationView {
  readonly status: ShopStatus;
  readonly application: BrandApplication | null;
}

export interface SubmitApplicationResult {
  readonly status: ShopStatus;
  readonly application: BrandApplication;
}

/** Владелец бренда в очереди модерации: email подтягивается из `identity`. */
export interface BrandOwnerSummary {
  readonly userId: string;
  readonly email: string | null;
}

export interface ModerationQueueItem extends ShopWithApplication {
  readonly owner: BrandOwnerSummary;
}

/** Допуск брендов: заявка со стороны бренда и решения модератора. */
@Injectable()
export class ShopModerationService {
  constructor(
    private readonly shops: ShopRepository,
    private readonly shopService: ShopsService,
    private readonly identity: AuthService,
    private readonly uow: UnitOfWork,
  ) {}

  /** Заявка бренда обёрнута в объект: `null` в корне Nest отдал бы пустое тело. */
  async getMyApplication(ownerUserId: string): Promise<MyApplicationView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    return { status: shop.status, application: await this.shops.getApplication(shop.id) };
  }

  /** Подача заявки: заявка, `returnPolicy` и переход статуса — одной транзакцией. */
  async submit(ownerUserId: string, body: BrandApplicationBody): Promise<SubmitApplicationResult> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const next = nextShopStatus(shop.status, 'SUBMIT');
    const now = new Date();

    const application = await this.uow.run(async (tx) => {
      const saved = await this.shops.submitApplication(
        {
          shopId: shop.id,
          legalName: body.legalName,
          inn: body.inn,
          contactPerson: body.contactPerson,
          contactEmail: body.contactEmail,
          portfolioUrls: body.portfolioUrls,
          productionDescription: body.productionDescription,
          rightsConfirmedAt: now,
          reviewMessage: null,
          submittedAt: now,
        },
        tx,
      );
      const updated = await this.shops.update(shop.id, { returnPolicy: body.returnPolicy }, tx);
      if (!updated) {
        throw DomainError.notFound('SHOP_NOT_FOUND', 'Мастерская не создана');
      }
      await this.shops.transition(
        {
          shopId: shop.id,
          from: shop.status,
          to: next,
          action: 'SUBMIT',
          internalReason: null,
          publicMessage: null,
          actorUserId: ownerUserId,
        },
        tx,
      );
      return saved;
    });

    return { status: next, application };
  }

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
    const application = await this.shops.getApplication(shopId);
    const events = await this.shops.listModerationEvents(shopId);
    return { shop, application, events };
  }

  async decide(adminUserId: string, shopId: string, body: ShopDecisionBody): Promise<ShopReview> {
    const shop = await this.findShop(shopId);
    this.assertNotOwnShop(adminUserId, shop);

    const next = nextShopStatus(shop.status, body.action);
    const internalReason = body.internalReason ?? null;
    const publicMessage = body.publicMessage ?? null;
    assertModerationNotes(body.action, { internalReason, publicMessage });

    // Бренд видит текст отказа в кабинете; для остальных решений `reviewMessage` не меняется.
    const reviewMessage =
      body.action === 'REQUEST_CHANGES' || body.action === 'REJECT' ? publicMessage : undefined;

    await this.shops.transition({
      shopId: shop.id,
      from: shop.status,
      to: next,
      action: body.action,
      internalReason,
      publicMessage,
      actorUserId: adminUserId,
      ...(reviewMessage !== undefined ? { reviewMessage } : {}),
    });

    return this.getForReview(adminUserId, shopId);
  }

  private async findShop(shopId: string): Promise<Shop> {
    const [shop] = await this.shops.findByIds([shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Мастерская не найдена');
    }
    return shop;
  }

  private assertNotOwnShop(adminUserId: string, shop: Shop): void {
    if (shop.ownerUserId === adminUserId) {
      throw DomainError.forbidden('OWN_SHOP_MODERATION', 'Нельзя модерировать свой бренд');
    }
  }
}
