import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CatalogService, type ProductListItem } from '../../catalog/index.js';
import { ShopsService, type Shop } from '../../shops/index.js';
import { CommunityRepository } from '../domain/community.repository.js';

/** Сколько новинок брендов возвращает лента подписок. */
export const FOLLOWS_FEED_LIMIT = 24;

/** Подписки покупателя: видимые бренды и их свежие товары. */
export interface FollowsFeed {
  readonly shops: readonly Shop[];
  readonly newProducts: readonly ProductListItem[];
}

/** Подписка с датой оформления: вход ленты уведомлений (этап 4 «Кабинеты v1»). */
export interface FollowedShop {
  readonly shopId: string;
  readonly followedAt: Date;
}

/**
 * Избранное и подписки (этап 8 «Демо v1»). Списки принадлежат только текущему
 * покупателю: `userId` приходит из principal, чужие данные недоступны.
 */
@Injectable()
export class CommunityService {
  constructor(
    private readonly community: CommunityRepository,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
  ) {}

  /** Видимые избранные товары: скрытые и снятые с публикации просто исчезают. */
  async listFavorites(userId: string): Promise<ProductListItem[]> {
    const productIds = await this.community.listFavoriteProductIds(userId);
    if (productIds.length === 0) {
      return [];
    }
    return this.catalog.getListItemsByIds(productIds);
  }

  /** Невидимый или несуществующий товар — `404`, повторное добавление идемпотентно. */
  async addFavorite(userId: string, productId: string): Promise<void> {
    const visible = await this.catalog.getListItemsByIds([productId]);
    if (visible.length === 0) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    await this.community.addFavorite(userId, productId);
  }

  removeFavorite(userId: string, productId: string): Promise<void> {
    return this.community.removeFavorite(userId, productId);
  }

  /**
   * Подписки: скрытые и приостановленные бренды отфильтровываются, лента новинок
   * собирается по видимым брендам одним запросом через `catalog`.
   */
  async getFollows(userId: string): Promise<FollowsFeed> {
    const followedIds = await this.community.listFollowedShopIds(userId);
    if (followedIds.length === 0) {
      return { shops: [], newProducts: [] };
    }

    const followed = await this.shops.getShopsByIds(followedIds);
    const byId = new Map(followed.map((shop) => [shop.id, shop]));
    const shops = followedIds.flatMap((shopId) => {
      const shop = byId.get(shopId);
      return shop && shop.status === 'ACTIVE' && !shop.isHidden ? [shop] : [];
    });
    if (shops.length === 0) {
      return { shops, newProducts: [] };
    }

    const newProducts = await this.catalog.listNewestByShops(
      shops.map((shop) => shop.id),
      FOLLOWS_FEED_LIMIT,
    );
    return { shops, newProducts };
  }

  /**
   * Подписки с датой оформления (этап 4 «Кабинеты v1»): лента уведомлений сравнивает
   * `followedAt` с `publishedAt` товара. Скрытые и приостановленные бренды отбрасываются.
   */
  async listFollowedShops(userId: string): Promise<FollowedShop[]> {
    const follows = await this.community.listFollows(userId);
    if (follows.length === 0) {
      return [];
    }

    const shops = await this.shops.getShopsByIds([...new Set(follows.map((item) => item.shopId))]);
    const visible = new Set(
      shops
        .filter((shop) => shop.status === 'ACTIVE' && !shop.isHidden)
        .map((shop) => shop.id),
    );
    return follows.filter((item) => visible.has(item.shopId));
  }

  /** Невидимый или несуществующий бренд — `404`, повторная подписка идемпотентна. */
  async addFollow(userId: string, shopId: string): Promise<void> {
    const [shop] = await this.shops.getShopsByIds([shopId]);
    if (!shop || shop.status !== 'ACTIVE' || shop.isHidden) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    await this.community.addFollow(userId, shopId);
  }

  removeFollow(userId: string, shopId: string): Promise<void> {
    return this.community.removeFollow(userId, shopId);
  }
}
