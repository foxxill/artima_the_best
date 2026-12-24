import { Injectable } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { AuthService, type AuthUser } from '../../identity/index.js';
import type { CreateShopBody, UpdateShopBody } from './dto/shop.dto.js';
import type { Shop } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';

export interface CreatedShop {
  readonly shop: Shop;
  readonly user: AuthUser;
  readonly token: string;
}

/** Публичный API модуля `shops` (MVP §4). */
@Injectable()
export class ShopsService {
  constructor(
    private readonly shops: ShopRepository,
    private readonly identity: AuthService,
  ) {}

  /** Витрина: только активные и не скрытые мастерские, иначе `404` неотличим от несуществующей. */
  async getShopBySlug(slug: string): Promise<Shop> {
    const shop = await this.shops.findBySlug(slug);
    if (!shop || shop.status !== 'ACTIVE' || shop.isHidden) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Мастерская не найдена');
    }
    return shop;
  }

  async getMyShop(ownerUserId: string): Promise<Shop> {
    const shop = await this.shops.findByOwnerId(ownerUserId);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Мастерская не создана');
    }
    return shop;
  }

  getShopsByIds(ids: readonly string[]): Promise<Shop[]> {
    return this.shops.findByIds(ids);
  }

  /**
   * id мастерских, которые можно показывать публично. `catalog` использует это вместо
   * `JOIN shops."Shop"`: чужие таблицы читает только `search` (MVP §4).
   */
  listActiveShopIds(): Promise<string[]> {
    return this.shops.findActiveIds();
  }

  /** Все бренды: админскому списку товаров нужен id каждого магазина. */
  listAllShopIds(): Promise<string[]> {
    return this.shops.findAllIds();
  }

  async createShop(ownerUserId: string, body: CreateShopBody): Promise<Result<CreatedShop>> {
    const existing = await this.shops.findByOwnerId(ownerUserId);
    if (existing) {
      return err(
        DomainError.conflict('SHOP_ALREADY_EXISTS', 'Мастерская уже создана', {
          shopId: existing.id,
          slug: existing.slug,
        }),
      );
    }

    // Роль выдаётся до создания: сбой на втором шаге оставит безвредную роль,
    // а не мастерскую, в которую владелец не может попасть.
    await this.identity.grantRole(ownerUserId, 'SELLER');

    let shop: Shop;
    try {
      shop = await this.shops.create({
        ownerUserId,
        slug: body.slug,
        name: body.name,
        description: body.description ?? null,
        city: body.city ?? null,
        logoUrl: body.logoUrl ?? null,
        contactPhone: body.contactPhone ?? null,
        pickupAddress: body.pickupAddress ?? null,
        returnPolicy: null,
        shippingPriceMinor: body.shippingPriceMinor,
        pickupAvailable: body.pickupAvailable,
      });
    } catch (error) {
      if (isDomainError(error)) {
        return err(error);
      }
      throw error;
    }

    // Cookie перевыпускается: в старом токене ролей `SELLER` ещё нет (MVP §5).
    const user = await this.identity.buildUser(ownerUserId);
    const token = await this.identity.issueToken(user);

    return ok({ shop, user, token });
  }

  async updateMyShop(ownerUserId: string, body: UpdateShopBody): Promise<Shop> {
    const shop = await this.getMyShop(ownerUserId);
    const updated = await this.shops.update(shop.id, body);
    if (!updated) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Мастерская не создана');
    }
    return updated;
  }
}
