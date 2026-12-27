import { Injectable } from '@nestjs/common';
import { CatalogService, type ProductListItem } from '../../catalog/index.js';
import { CommunityService } from '../../community/index.js';
import { OrderService } from '../../orders/index.js';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NEW_PRODUCT_SCAN_LIMIT,
  NOTIFICATION_FEED_LIMIT,
  NOTIFICATION_FEED_WINDOW_DAYS,
  ORDER_STATUS_LABELS,
  RESTOCK_SCAN_LIMIT,
  type NotificationItem,
  type NotificationPreferences,
  type NotificationPreferencesPatch,
  type NotificationSettingRecord,
} from '../domain/notification.entity.js';
import { NotificationRepository } from '../domain/notification.repository.js';

/** Лента и настройки уведомлений в одном ответе. */
export interface NotificationFeed {
  readonly items: readonly NotificationItem[];
  readonly unseenCount: number;
  readonly preferences: NotificationPreferences;
}

/** Настройки вместе с `lastSeenAt`: нужен кабинету для счётчика. */
export type NotificationPreferencesView = NotificationSettingRecord;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Лента уведомлений v1 (этап 4 «Кабинеты v1», ADR-0004): событий в БД нет, всё
 * собирается из данных владельцев через их публичные порты — `catalog`, `community`,
 * `orders`. Лента всегда принадлежит текущему пользователю: `userId` из principal.
 */
@Injectable()
export class NotificationService {
  constructor(
    private readonly settings: NotificationRepository,
    private readonly catalog: CatalogService,
    private readonly community: CommunityService,
    private readonly orders: OrderService,
  ) {}

  /**
   * Окно — 30 дней, лимит — 30 событий, `createdAt DESC`. Выключенный тип не читает
   * соответствующие порты: настройки экономят запросы, а не только скрывают выдачу.
   */
  async getFeed(userId: string): Promise<NotificationFeed> {
    const setting = await this.settings.findSetting(userId);
    const preferences = toPreferences(setting);
    const since = new Date(Date.now() - NOTIFICATION_FEED_WINDOW_DAYS * DAY_MS);

    const [newProducts, orderEvents, restocks, sales] = await Promise.all([
      preferences.newProduct ? this.listNewProductItems(userId, since) : [],
      preferences.orderStatus ? this.listOrderStatusItems(userId, since) : [],
      preferences.backInStock ? this.listBackInStockItems(userId, since) : [],
      preferences.newOrder ? this.listNewOrderItems(userId, since) : [],
    ]);

    const items = [...newProducts, ...orderEvents, ...restocks, ...sales]
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
      .slice(0, NOTIFICATION_FEED_LIMIT);

    const lastSeenAt = setting?.lastSeenAt ?? null;
    const unseenCount = lastSeenAt
      ? items.filter((item) => item.createdAt > lastSeenAt).length
      : items.length;

    return { items, unseenCount, preferences };
  }

  /** Открытие ленты: `lastSeenAt = now`; `GET` сам отметку не двигает. */
  markSeen(userId: string): Promise<void> {
    return this.settings.markSeen(userId, new Date());
  }

  async getPreferences(userId: string): Promise<NotificationPreferencesView> {
    return toSettingView(await this.settings.findSetting(userId));
  }

  async updatePreferences(
    userId: string,
    patch: NotificationPreferencesPatch,
  ): Promise<NotificationPreferencesView> {
    return this.settings.updatePreferences(userId, patch);
  }

  /** Новинки брендов из подписок: товар опубликован уже после подписки. */
  private async listNewProductItems(
    userId: string,
    since: Date,
  ): Promise<NotificationItem[]> {
    const follows = await this.community.listFollowedShops(userId);
    if (follows.length === 0) {
      return [];
    }

    const followedAt = new Map(follows.map((item) => [item.shopId, item.followedAt]));
    const products = await this.catalog.listNewestByShops(
      follows.map((item) => item.shopId),
      NEW_PRODUCT_SCAN_LIMIT,
    );

    return products.flatMap((product): NotificationItem[] => {
      const subscribedAt = followedAt.get(product.shopId);
      if (!subscribedAt || product.publishedAt <= subscribedAt || product.publishedAt < since) {
        return [];
      }
      return [
        {
          id: `product:${product.id}`,
          type: 'newProduct',
          title: `Новинка: ${product.title}`,
          body: product.shopName,
          link: productLink(product),
          createdAt: product.publishedAt,
        },
      ];
    });
  }

  /** Смена статуса заказа: только действия бренда и системы, без собственного checkout. */
  private async listOrderStatusItems(
    userId: string,
    since: Date,
  ): Promise<NotificationItem[]> {
    const events = await this.orders.listBuyerOrderEvents(userId, since);
    return events.map((event) => ({
      id: `order:${event.orderId}:${event.createdAt.toISOString()}`,
      type: 'orderStatus',
      title: `Заказ ${event.number}: ${ORDER_STATUS_LABELS[event.toStatus] ?? event.toStatus}`,
      link: `/orders/${event.orderId}`,
      createdAt: event.createdAt,
    }));
  }

  /**
   * Возврат в наличие: ручное пополнение остатка товара, который лежит в избранном.
   * Точной даты добавления в избранное нет, поэтому эвристика — «товар в избранном
   * сейчас» (зафиксировано в ADR-0004).
   */
  private async listBackInStockItems(
    userId: string,
    since: Date,
  ): Promise<NotificationItem[]> {
    const favorites = await this.community.listFavorites(userId);
    if (favorites.length === 0) {
      return [];
    }

    const favoriteIds = new Set(favorites.map((product) => product.id));
    const restocked = await this.catalog.listRestockedProducts(since, RESTOCK_SCAN_LIMIT);
    return restocked.flatMap(({ product, restockedAt }): NotificationItem[] => {
      if (!favoriteIds.has(product.id)) {
        return [];
      }
      return [
        {
          id: `restock:${product.id}:${restockedAt.toISOString()}`,
          type: 'backInStock',
          title: `«${product.title}» снова в наличии`,
          body: product.shopName,
          link: productLink(product),
          createdAt: restockedAt,
        },
      ];
    });
  }

  /** Оплата заказа в мастерской: без мастерской порт `orders` вернёт пусто. */
  private async listNewOrderItems(userId: string, since: Date): Promise<NotificationItem[]> {
    const sales = await this.orders.listShopOrderEvents(userId, since);
    return sales.map((event) => ({
      id: `sale:${event.orderId}:${event.paidAt.toISOString()}`,
      type: 'newOrder',
      title: `Новый заказ ${event.number}`,
      body: `Оплачен на ${formatPriceMinor(event.totalMinor)}`,
      link: '/seller/orders',
      createdAt: event.paidAt,
    }));
  }
}

function toPreferences(setting: NotificationSettingRecord | null): NotificationPreferences {
  if (!setting) {
    return DEFAULT_NOTIFICATION_PREFERENCES;
  }
  return {
    newProduct: setting.newProduct,
    orderStatus: setting.orderStatus,
    backInStock: setting.backInStock,
    newOrder: setting.newOrder,
  };
}

function toSettingView(setting: NotificationSettingRecord | null): NotificationPreferencesView {
  return { ...toPreferences(setting), lastSeenAt: setting?.lastSeenAt ?? null };
}

function productLink(product: ProductListItem): string {
  return `/shops/${product.shopSlug}/products/${product.slug}`;
}

/** Цена в минорных единицах → «1 200 ₽» для текста уведомления. */
function formatPriceMinor(amountMinor: number): string {
  return `${(amountMinor / 100).toLocaleString('ru-RU')} ₽`;
}

