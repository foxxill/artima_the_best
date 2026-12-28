import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import { CatalogService } from '../../catalog/index.js';
import { AuthService } from '../../identity/index.js';
import { ShopsService, isShopStorefrontVisible } from '../../shops/index.js';
import { CollectionRepository } from '../domain/collection.repository.js';
import {
  assertSelectionRevocable,
  resolveSelectionExpiry,
  type EditorialSelection,
  type EditorialSelectionStatus,
  type EditorialSelectionTarget,
} from '../domain/selection.entity.js';
import { SelectionRepository } from '../domain/selection.repository.js';
import type { CreateSelectionBody, UpdateSelectionBody } from './dto/selection.dto.js';

/** Код письма об автоснятии метки по сроку (`D-17`); совпадает с `code` шаблона. */
export const SELECTION_EXPIRED_EVENT = 'editorial.selection_expired';
/** Код письма об автоскрытии товара из подборки (`CAT-16`). */
export const COLLECTION_ITEM_HIDDEN_EVENT = 'editorial.collection_item_hidden';

/** Метка в админке (`ADM-26`): объект, подборка, срок и статус. */
export interface AdminSelectionView {
  readonly id: string;
  readonly targetType: EditorialSelectionTarget;
  readonly targetId: string;
  /** Название объекта: товар (видимый) или бренд; `null` — объект недоступен. */
  readonly targetTitle: string | null;
  readonly collection: {
    readonly id: string;
    readonly slug: string;
    readonly title: string;
  } | null;
  readonly status: EditorialSelectionStatus;
  readonly expiresAt: Date;
  readonly createdByUserId: string;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

/** Итог тика воркера редакции: снятые метки и скрытые из подборок товары. */
export interface EditorialMaintenanceResult {
  readonly expiredSelections: number;
  readonly hiddenItems: number;
}

/**
 * Метки «Выбор редакции» (`CAT-08`, `ADM-26`, §7.3): ставит только редакция из админки,
 * метка не продаётся и не влияет на органическое ранжирование. Срок снимает воркер
 * (`D-17`), недоступный товар убирается из подборки с письмом куратору (`CAT-16`).
 */
@Injectable()
export class SelectionService {
  private readonly logger = new Logger(SelectionService.name);

  constructor(
    private readonly selections: SelectionRepository,
    private readonly collections: CollectionRepository,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly identity: AuthService,
    private readonly notifications: NotificationQueue,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async listAll(): Promise<AdminSelectionView[]> {
    const rows = await this.selections.listAll();
    return this.toAdminViews(rows);
  }

  async create(actorUserId: string, body: CreateSelectionBody): Promise<AdminSelectionView> {
    const now = new Date();
    const expiresAt = resolveSelectionExpiry(
      body.expiresAt,
      now,
      this.config.EDITORIAL_SELECTION_TTL_DAYS,
    );
    await this.assertTargetAvailable(body.targetType, body.targetId);
    const collectionId = body.collectionId ?? null;
    if (collectionId !== null) {
      await this.requireCollection(collectionId);
    }

    const existing = await this.selections.findActiveByTarget(body.targetType, body.targetId);
    if (existing) {
      throw DomainError.conflict(
        'SELECTION_ALREADY_ACTIVE',
        'У объекта уже есть активная метка «Выбор редакции»',
        { selectionId: existing.id, expiresAt: existing.expiresAt },
      );
    }

    const created = await this.selections.create({
      targetType: body.targetType,
      targetId: body.targetId,
      collectionId,
      expiresAt,
      createdByUserId: actorUserId,
    });
    return this.toAdminView(created);
  }

  async update(id: string, body: UpdateSelectionBody): Promise<AdminSelectionView> {
    const current = await this.requireSelection(id);
    if (current.status !== 'ACTIVE') {
      throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Метка уже не активна', {
        status: current.status,
      });
    }
    if (body.collectionId) {
      await this.requireCollection(body.collectionId);
    }
    const updated = await this.selections.update(id, {
      ...(body.expiresAt !== undefined ? { expiresAt: body.expiresAt } : {}),
      ...(body.collectionId !== undefined ? { collectionId: body.collectionId } : {}),
    });
    if (!updated) {
      throw DomainError.notFound('SELECTION_NOT_FOUND', 'Метка не найдена');
    }
    return this.toAdminView(updated);
  }

  /** Снятие метки редактором: запись остаётся в истории со статусом `REVOKED`. */
  async revoke(id: string): Promise<AdminSelectionView> {
    const current = await this.requireSelection(id);
    assertSelectionRevocable(current);
    const revoked = await this.selections.revoke(id, new Date());
    if (!revoked) {
      throw DomainError.notFound('SELECTION_NOT_FOUND', 'Метка не найдена');
    }
    return this.toAdminView(revoked);
  }

  /**
   * Тик воркера (`D-17`, `CAT-16`): снимает просроченные метки и убирает из подборок
   * товары, ставшие недоступными. Куратор получает письмо через outbox.
   */
  async runMaintenance(now: Date): Promise<EditorialMaintenanceResult> {
    const expired = await this.selections.expireDue(now);
    for (const selection of expired) {
      await this.notifySelectionExpired(selection);
    }
    const hiddenItems = await this.hideUnavailableItems();
    return { expiredSelections: expired.length, hiddenItems };
  }

  /**
   * `CAT-16`: недоступный товар (скрыт модератором, снят с публикации, бренд скрыт)
   * автоматически убирается из состава подборки, а куратор получает письмо.
   */
  private async hideUnavailableItems(): Promise<number> {
    const collections = await this.collections.listAll();
    let hidden = 0;
    for (const collection of collections) {
      if (collection.items.length === 0) {
        continue;
      }
      const ids = collection.items.map((item) => item.productId);
      const visible = await this.catalog.getListItemsByIds(ids);
      const visibleIds = new Set(visible.map((item) => item.id));
      const unavailable = ids.filter((id) => !visibleIds.has(id));
      if (unavailable.length === 0) {
        continue;
      }
      await this.collections.replaceItems(
        collection.id,
        ids.filter((id) => visibleIds.has(id)),
      );
      hidden += unavailable.length;
      await this.notifyItemsHidden(collection, unavailable);
    }
    return hidden;
  }

  private async notifySelectionExpired(selection: EditorialSelection): Promise<void> {
    const email = await this.curatorEmail(selection.createdByUserId);
    if (!email) {
      return;
    }
    const targetTitle = await this.targetTitle(selection.targetType, selection.targetId);
    await this.enqueue({
      eventType: SELECTION_EXPIRED_EVENT,
      recipientUserId: selection.createdByUserId,
      recipientEmail: email,
      data: {
        targetTitle: targetTitle ?? selection.targetId,
        expiredAt: formatDateRu(selection.expiresAt),
        link: '/admin/selections',
      },
      idempotencyKey: `${SELECTION_EXPIRED_EVENT}:${selection.id}`,
    });
  }

  private async notifyItemsHidden(
    collection: { readonly id: string; readonly title: string; readonly createdByUserId: string },
    productIds: readonly string[],
  ): Promise<void> {
    const email = await this.curatorEmail(collection.createdByUserId);
    if (!email) {
      return;
    }
    const titles = await this.productTitles(productIds);
    for (const productId of productIds) {
      await this.enqueue({
        eventType: COLLECTION_ITEM_HIDDEN_EVENT,
        recipientUserId: collection.createdByUserId,
        recipientEmail: email,
        data: {
          productTitle: titles.get(productId) ?? productId,
          collectionTitle: collection.title,
          link: '/admin/collections',
        },
        idempotencyKey: `${COLLECTION_ITEM_HIDDEN_EVENT}:${collection.id}:${productId}`,
      });
    }
  }

  private async enqueue(input: {
    readonly eventType: string;
    readonly recipientUserId: string;
    readonly recipientEmail: string;
    readonly data: Readonly<Record<string, string>>;
    readonly idempotencyKey: string;
  }): Promise<void> {
    try {
      await this.notifications.enqueue({
        eventType: input.eventType,
        recipientUserId: input.recipientUserId,
        recipientEmail: input.recipientEmail,
        data: input.data,
        idempotencyKey: input.idempotencyKey,
      });
    } catch (error) {
      // Письмо не должно ломать тик: метка уже снята, состав подборки уже сохранён.
      this.logger.warn(`Письмо редакции не поставлено в outbox: ${String(error)}`);
    }
  }

  private async curatorEmail(userId: string): Promise<string | null> {
    const account = await this.identity.getAccount(userId);
    return account?.email ?? null;
  }

  private async requireSelection(id: string): Promise<EditorialSelection> {
    const selection = await this.selections.findById(id);
    if (!selection) {
      throw DomainError.notFound('SELECTION_NOT_FOUND', 'Метка не найдена');
    }
    return selection;
  }

  private async requireCollection(id: string): Promise<void> {
    const collection = await this.collections.findById(id);
    if (!collection) {
      throw DomainError.notFound('COLLECTION_NOT_FOUND', 'Подборка не найдена');
    }
  }

  /** Метка ставится только на доступный объект: скрытый товар или бренд — `422`. */
  private async assertTargetAvailable(
    targetType: EditorialSelectionTarget,
    targetId: string,
  ): Promise<void> {
    if (targetType === 'PRODUCT') {
      const items = await this.catalog.getListItemsByIds([targetId]);
      if (items.length === 0) {
        throw DomainError.validation(
          'SELECTION_TARGET_UNAVAILABLE',
          'Товар недоступен для метки «Выбор редакции»',
          { targetType, targetId },
        );
      }
      return;
    }
    const [shop] = await this.shops.getShopsByIds([targetId]);
    if (!shop || shop.isHidden || !isShopStorefrontVisible(shop)) {
      throw DomainError.validation(
        'SELECTION_TARGET_UNAVAILABLE',
        'Бренд недоступен для метки «Выбор редакции»',
        { targetType, targetId },
      );
    }
  }

  private async toAdminViews(rows: readonly EditorialSelection[]): Promise<AdminSelectionView[]> {
    const productIds = rows.filter((row) => row.targetType === 'PRODUCT').map((row) => row.targetId);
    const shopIds = rows.filter((row) => row.targetType === 'BRAND').map((row) => row.targetId);
    const [products, shops] = await Promise.all([
      this.catalog.getListItemsByIds(productIds),
      this.shops.getShopsByIds(shopIds),
    ]);
    const productTitles = new Map(products.map((item) => [item.id, item.title]));
    const shopNames = new Map(shops.map((shop) => [shop.id, shop.name]));
    const collectionIds = [
      ...new Set(rows.map((row) => row.collectionId).filter((id): id is string => id !== null)),
    ];
    const collections = await Promise.all(collectionIds.map((id) => this.collections.findById(id)));
    const collectionsById = new Map(
      collections
        .filter((collection): collection is NonNullable<typeof collection> => collection !== null)
        .map((collection) => [collection.id, collection]),
    );

    return rows.map((row) => {
      const collection = row.collectionId ? collectionsById.get(row.collectionId) : undefined;
      return {
        id: row.id,
        targetType: row.targetType,
        targetId: row.targetId,
        targetTitle:
          row.targetType === 'PRODUCT'
            ? productTitles.get(row.targetId) ?? null
            : shopNames.get(row.targetId) ?? null,
        collection: collection
          ? { id: collection.id, slug: collection.slug, title: collection.title }
          : null,
        status: row.status,
        expiresAt: row.expiresAt,
        createdByUserId: row.createdByUserId,
        revokedAt: row.revokedAt,
        createdAt: row.createdAt,
      };
    });
  }

  private async toAdminView(row: EditorialSelection): Promise<AdminSelectionView> {
    const [view] = await this.toAdminViews([row]);
    if (!view) {
      throw DomainError.notFound('SELECTION_NOT_FOUND', 'Метка не найдена');
    }
    return view;
  }

  private async targetTitle(
    targetType: EditorialSelectionTarget,
    targetId: string,
  ): Promise<string | null> {
    if (targetType === 'PRODUCT') {
      const titles = await this.productTitles([targetId]);
      return titles.get(targetId) ?? null;
    }
    const [shop] = await this.shops.getShopsByIds([targetId]);
    return shop?.name ?? null;
  }

  private async productTitles(ids: readonly string[]): Promise<Map<string, string>> {
    const items = await this.catalog.getListItemsByIds(ids);
    return new Map(items.map((item) => [item.id, item.title]));
  }
}

/** Дата в письме: `дд.мм.гггг` без зависимости от локали сервера. */
function formatDateRu(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getUTCFullYear()}`;
}
