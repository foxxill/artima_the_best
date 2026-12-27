import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import { ShopsService } from '../../shops/index.js';
import {
  assertDecisionReasons,
  MODERATION_RISK_WEIGHT,
  MODERATION_SCOPE,
  moderationRisk,
  nextReviewState,
  POLICY_VERSION,
  reviewDeadline,
  type ModerationAction,
  type ModerationFieldReasons,
  type ModerationRisk,
} from '../domain/moderation-queue.js';
import { ModerationReasonRepository, type ModerationReason } from '../domain/moderation-reason.repository.js';
import { assertProductModerationNotes } from '../domain/product-moderation.js';
import type {
  ProductModerationAction,
  ProductModerationEvent,
  ProductWithVariants,
} from '../domain/product.entity.js';
import { ProductRepository } from '../domain/product.repository.js';
import { CatalogService } from './catalog.service.js';
import type {
  ProductModerationBody,
  ProductModerationQuery,
} from './dto/product-moderation.dto.js';

/** Бренд в ответе модерации: только публичные поля и id для ссылок. */
export interface ModerationProductShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface ModerationProductItem {
  readonly product: ProductWithVariants;
  readonly shop: ModerationProductShop;
}

/** Карточка товара для решения: сам товар, бренд и история событий. */
export interface ProductReview extends ModerationProductItem {
  readonly events: readonly ProductModerationEvent[];
}

/** Элемент очереди ручной модерации (этап 2.3, `ADM-06`): товар, бренд и риск. */
export interface ModerationQueueItem extends ModerationProductItem {
  readonly risk: ModerationRisk;
}

/** Фильтры очереди: состояние проверки, риск, давность подачи и бренд. */
export interface ModerationQueueQuery {
  readonly state?: 'PENDING' | 'IN_REVIEW';
  readonly risk?: ModerationRisk;
  readonly age?: number;
  readonly shopId?: string;
}

/** Решение модератора из очереди: код причины и причины по полям — из словаря. */
export interface ModerationDecisionBody {
  readonly decisionCode?: string;
  readonly fieldReasons?: ModerationFieldReasons;
  readonly internalReason?: string;
  readonly publicMessage?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Скрытие товаров модератором (этап 4 «Демо v1»): товар уходит из витрины, карточки,
 * поиска и корзины; вернуть его может только явный `restore`. Свой бренд модерировать
 * нельзя — `403 OWN_SHOP_MODERATION`, как в допуске брендов.
 */
@Injectable()
export class ProductModerationService {
  private readonly logger = new Logger(ProductModerationService.name);

  constructor(
    private readonly products: ProductRepository,
    private readonly shops: ShopsService,
    private readonly catalog: CatalogService,
    private readonly reasons: ModerationReasonRepository,
    private readonly notifications: NotificationQueue,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Словарь причин модерации для формы решения и экрана «Требует исправлений». */
  listReasons(): Promise<ModerationReason[]> {
    return this.reasons.listActive();
  }

  /**
   * Очередь ручной модерации (этап 2.3, `ADM-06`): сначала риск-категории, потом первые
   * товары новых брендов, внутри группы — от старых к новым.
   */
  async queue(query: ModerationQueueQuery): Promise<ModerationQueueItem[]> {
    const rows = await this.products.listModerationQueue({
      ...(query.state ? { states: [query.state] } : {}),
      ...(query.shopId ? { shopId: await this.requireShopId(query.shopId) } : {}),
      ...(query.age !== undefined
        ? { submittedBefore: new Date(Date.now() - query.age * DAY_MS) }
        : {}),
    });
    if (rows.length === 0) {
      return [];
    }

    const reviewedByShop = new Map<string, number>();
    for (const shopId of new Set(rows.map((row) => row.product.shopId))) {
      reviewedByShop.set(shopId, await this.products.countReviewedByShop(shopId));
    }

    const ranked = rows
      .map((row) => ({
        product: row.product,
        risk: moderationRisk({
          reviewedCount: reviewedByShop.get(row.product.shopId) ?? 0,
          categoryPath: row.categoryPath,
          riskSlugs: this.config.MODERATION_RISK_CATEGORY_SLUGS,
          newShopLimit: this.config.MODERATION_NEW_SHOP_LIMIT,
        }),
      }))
      .filter((item) => query.risk === undefined || item.risk === query.risk)
      .sort(
        (left, right) =>
          MODERATION_RISK_WEIGHT[right.risk] - MODERATION_RISK_WEIGHT[left.risk] ||
          submittedAt(left.product) - submittedAt(right.product),
      );

    const withShops = await this.withShops(ranked.map((item) => item.product));
    const shopOf = new Map(withShops.map((item) => [item.product.id, item.shop]));

    return ranked.flatMap((item) => {
      const shop = shopOf.get(item.product.id);
      return shop ? [{ product: item.product, shop, risk: item.risk }] : [];
    });
  }

  async list(query: ProductModerationQuery): Promise<ModerationProductItem[]> {
    const shopIds = query.shopId
      ? [await this.requireShopId(query.shopId)]
      : await this.shops.listAllShopIds();
    if (shopIds.length === 0) {
      return [];
    }

    const rows = await this.products.listByShopIds(shopIds);
    const needle = query.q?.toLowerCase() ?? '';
    const onlyHidden = query.hidden === undefined ? null : query.hidden === 'true';
    const filtered = rows.filter((product) => {
      if (onlyHidden !== null && (product.moderationHiddenAt !== null) !== onlyHidden) {
        return false;
      }
      if (
        needle.length > 0 &&
        !product.title.toLowerCase().includes(needle) &&
        !product.slug.toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });

    return this.withShops(filtered);
  }

  async getForReview(adminUserId: string, productId: string): Promise<ProductReview> {
    const item = await this.findProduct(adminUserId, productId);
    const events = await this.products.listModerationEvents(productId);
    return { ...item, events };
  }

  hide(
    adminUserId: string,
    productId: string,
    body: ProductModerationBody,
  ): Promise<ProductReview> {
    return this.moderate(adminUserId, productId, 'HIDE', body);
  }

  restore(
    adminUserId: string,
    productId: string,
    body: ProductModerationBody,
  ): Promise<ProductReview> {
    return this.moderate(adminUserId, productId, 'RESTORE', body);
  }

  /** Взять товар в работу: `PENDING → IN_REVIEW`, срок решения — окно из конфига. */
  take(adminUserId: string, productId: string, body: ModerationDecisionBody): Promise<ProductReview> {
    return this.decide(adminUserId, productId, 'TAKE', body);
  }

  /** Одобрить: `PENDING/IN_REVIEW → AUTO_REVIEW`; публикация остаётся за брендом. */
  approve(
    adminUserId: string,
    productId: string,
    body: ModerationDecisionBody,
  ): Promise<ProductReview> {
    return this.decide(adminUserId, productId, 'APPROVE', body);
  }

  /** Вернуть на исправление: `→ CHANGES_REQUESTED`, причины — из словаря. */
  requestChanges(
    adminUserId: string,
    productId: string,
    body: ModerationDecisionBody,
  ): Promise<ProductReview> {
    return this.decide(adminUserId, productId, 'REQUEST_CHANGES', body);
  }

  /** Скрыть из очереди: товар уходит с витрины и получает сообщение бренду. */
  hideFromQueue(
    adminUserId: string,
    productId: string,
    body: ModerationDecisionBody,
  ): Promise<ProductReview> {
    return this.decide(adminUserId, productId, 'HIDE', body);
  }

  /** Эскалация в T&S: товар остаётся в работе, факт фиксируется событием. */
  escalate(
    adminUserId: string,
    productId: string,
    body: ModerationDecisionBody,
  ): Promise<ProductReview> {
    return this.decide(adminUserId, productId, 'ESCALATE', body);
  }

  private async moderate(
    adminUserId: string,
    productId: string,
    action: ProductModerationAction,
    body: ProductModerationBody,
  ): Promise<ProductReview> {
    await this.findProduct(adminUserId, productId);

    const internalReason = body.internalReason ?? null;
    const publicMessage = body.publicMessage ?? null;
    assertProductModerationNotes(action, { internalReason, publicMessage });

    const hidden = action === 'HIDE';
    const updated = await this.products.setModerationHidden(productId, hidden, {
      // Сообщение бренду хранится в товаре; при возврате метка скрытия снимается.
      note: hidden ? publicMessage : null,
      actorUserId: adminUserId,
      internalReason,
      publicMessage,
    });
    if (!updated) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    await this.catalog.refreshSearch([productId]);
    return this.getForReview(adminUserId, productId);
  }

  /**
   * Решение очереди (этап 2.3): переход состояния, причины из словаря, событие с `scope`
   * и версией политики, письмо бренду для `REQUEST_CHANGES`/`HIDE`.
   */
  private async decide(
    adminUserId: string,
    productId: string,
    action: ModerationAction,
    body: ModerationDecisionBody,
  ): Promise<ProductReview> {
    const item = await this.findProduct(adminUserId, productId);
    const dictionary = await this.reasons.listActive();
    const decisionCode = body.decisionCode?.trim() || null;
    const fieldReasons = body.fieldReasons ?? {};
    assertDecisionReasons(
      action,
      { decisionCode, fieldReasons },
      dictionary.map((reason) => reason.code),
    );

    const nextState = nextReviewState(item.product.reviewState, action);
    const hidden = action === 'HIDE';
    const publicMessage = body.publicMessage?.trim() || null;
    const updated = await this.products.applyModerationDecision(productId, {
      action,
      nextState,
      reviewDeadlineAt:
        nextState === 'IN_REVIEW'
          ? reviewDeadline(new Date(), this.config.MODERATION_REVIEW_DEADLINE_HOURS)
          : null,
      hidden,
      note: hidden ? publicMessage : null,
      actorUserId: adminUserId,
      internalReason: body.internalReason?.trim() || null,
      publicMessage,
      decisionCode,
      fieldReasons,
      scope: MODERATION_SCOPE,
      policyVersion: POLICY_VERSION,
    });
    if (!updated) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    await this.catalog.refreshSearch([productId]);
    const message = publicMessage ?? reasonLabels(decisionCode, fieldReasons, dictionary);
    await this.notifyBrand(updated, action, message);
    return this.getForReview(adminUserId, productId);
  }

  /** Письмо бренду о решении: только `REQUEST_CHANGES` и `HIDE` (остальные — без письма). */
  private async notifyBrand(
    product: ProductWithVariants,
    action: ModerationAction,
    message: string,
  ): Promise<void> {
    const eventType =
      action === 'REQUEST_CHANGES'
        ? 'moderation.changes_requested'
        : action === 'HIDE'
          ? 'moderation.hidden'
          : null;
    if (eventType === null) {
      return;
    }

    try {
      const [shop] = await this.shops.getShopsByIds([product.shopId]);
      if (!shop) {
        return;
      }
      const emails = await this.shops.getOwnerEmails([shop.ownerUserId]);
      const email = emails.get(shop.ownerUserId);
      if (!email) {
        return;
      }

      await this.notifications.enqueue({
        eventType,
        recipientUserId: shop.ownerUserId,
        recipientEmail: email,
        data: {
          displayName: shop.name,
          productTitle: product.title,
          message,
          link: '/seller/products',
        },
        // Ключ привязан к решению (время изменения товара): повтор не создаст второе письмо.
        idempotencyKey: `${eventType}:${product.id}:${product.updatedAt.getTime()}`,
      });
    } catch (error) {
      this.logger.warn(`Не удалось поставить письмо о решении по ${product.id}: ${String(error)}`);
    }
  }

  private async findProduct(adminUserId: string, productId: string): Promise<ModerationProductItem> {
    const [product] = await this.products.findByIds([productId]);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    const items = await this.withShops([product]);
    const item = items[0];
    if (!item) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    const [shop] = await this.shops.getShopsByIds([product.shopId]);
    if (shop?.ownerUserId === adminUserId) {
      throw DomainError.forbidden('OWN_SHOP_MODERATION', 'Нельзя модерировать свой бренд');
    }
    return item;
  }

  private async withShops(products: readonly ProductWithVariants[]): Promise<ModerationProductItem[]> {
    if (products.length === 0) {
      return [];
    }
    const shops = await this.shops.getShopsByIds([...new Set(products.map((row) => row.shopId))]);
    const byId = new Map(shops.map((shop) => [shop.id, shop]));

    const items: ModerationProductItem[] = [];
    for (const product of products) {
      const shop = byId.get(product.shopId);
      if (!shop) {
        continue;
      }
      items.push({ product, shop: { id: shop.id, slug: shop.slug, name: shop.name } });
    }
    return items;
  }

  private async requireShopId(shopId: string): Promise<string> {
    const [shop] = await this.shops.getShopsByIds([shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    return shop.id;
  }
}

/** Время подачи товара: очередь сортируется от старых к новым (`ADM-06`). */
function submittedAt(product: ProductWithVariants): number {
  return (product.submittedAt ?? product.updatedAt).getTime();
}

/** Подписи причин решения из словаря — текст письма, если модератор не написал сообщение. */
function reasonLabels(
  decisionCode: string | null,
  fieldReasons: ModerationFieldReasons,
  dictionary: readonly { readonly code: string; readonly label: string }[],
): string {
  const codes = new Set<string>();
  if (decisionCode) {
    codes.add(decisionCode);
  }
  for (const list of Object.values(fieldReasons)) {
    for (const code of list) {
      codes.add(code);
    }
  }
  const labels = dictionary.filter((reason) => codes.has(reason.code)).map((reason) => reason.label);
  return labels.length > 0 ? labels.join('; ') : 'Подробности — в карточке товара';
}
