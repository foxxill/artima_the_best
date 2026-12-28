import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  ShopAccessResolver,
  type ShopAccess,
  type ShopAccessLevel,
} from '../../../shared/kernel/shops/shop-access.port.js';
import { assertShopAccess, isShopAction, type ShopRole } from '../domain/shop-permissions.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { TeamRepository } from '../domain/team.repository.js';

/**
 * Реализация kernel-порта `ShopAccessResolver` (этап 3.4): роль пользователя в бренде
 * и проверка матрицы PRODUCT_MAP §4.10. Владелец — `Shop.ownerUserId`, остальные роли
 * живут в `shops.ShopMember`.
 */
@Injectable()
export class ShopAccessService extends ShopAccessResolver {
  constructor(
    private readonly shops: ShopRepository,
    private readonly team: TeamRepository,
  ) {
    super();
  }

  async resolve(userId: string): Promise<ShopAccess | null> {
    const owned = await this.shops.findByOwnerId(userId);
    if (owned) {
      return { shopId: owned.id, role: 'SHOP_OWNER' };
    }
    const membership = await this.team.findMembershipByAccount(userId);
    return membership ? { shopId: membership.shopId, role: membership.role } : null;
  }

  async require(userId: string, action: string, level: ShopAccessLevel): Promise<ShopAccess> {
    const access = await this.resolve(userId);
    if (!access) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не создан');
    }
    if (!isShopAction(action)) {
      throw DomainError.validation('VALIDATION_ERROR', `Неизвестное действие кабинета: ${action}`);
    }
    assertShopAccess(access.role as ShopRole, action, level);
    return access;
  }
}
