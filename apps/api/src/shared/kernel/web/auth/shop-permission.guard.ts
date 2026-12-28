import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '../../errors/domain-error.js';
import { ShopAccessResolver, type ShopAccessLevel } from '../../shops/shop-access.port.js';
import type { AuthenticatedRequest } from './auth.guard.js';

export const SHOP_PERMISSION_KEY = 'shop:permission';

export interface ShopPermissionRequirement {
  readonly action: string;
  readonly level: ShopAccessLevel;
}

/**
 * Требуемое право команды бренда на хендлере или контроллере (этап 3.4).
 * `action` — строка матрицы PRODUCT_MAP §4.10, `level` — `FULL` (по умолчанию) или `READ`.
 */
export const ShopPermission = (action: string, level: ShopAccessLevel = 'FULL') =>
  SetMetadata(SHOP_PERMISSION_KEY, { action, level });

/**
 * Проверяет право роли команды бренда до входа в use-case. Матрицу знает домен `shops`,
 * поэтому гард только спрашивает порт `ShopAccessResolver` — так `catalog`, `orders` и
 * `reviews` не импортируют `shops` и цикл модулей не возникает.
 *
 * Владение ресурсом по-прежнему проверяет use-case: гард отвечает за «можно ли роли
 * это действие», а не за «чей это товар».
 */
@Injectable()
export class ShopPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: ShopAccessResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<ShopPermissionRequirement | undefined>(
      SHOP_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = request.principal;
    if (!principal) {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }

    request.shopAccess = await this.access.require(
      principal.userId,
      required.action,
      required.level,
    );
    return true;
  }
}
