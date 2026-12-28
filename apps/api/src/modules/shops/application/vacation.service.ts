import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { BrandOrdersPort } from '../../../shared/kernel/orders/brand-orders.port.js';
import type { Shop, ShopStatus } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import {
  assertLifecycleAllowed,
  assertVacationPlan,
  describeShopVacation,
  vacationStatusFor,
  type ShopVacationView,
  type VacationPlan,
} from '../domain/vacation.js';
import { ShopsService } from './shops.service.js';
import type { SetVacationBody } from './dto/vacation.dto.js';

/** Состояние отпуска бренда: его отдаёт `POST /api/studio/vacation`. */
export interface VacationStateView {
  readonly status: ShopStatus;
  readonly vacation: ShopVacationView | null;
}

/** Состояние закрытия бренда: его отдаёт `POST /api/studio/close-request`. */
export interface CloseRequestView {
  readonly status: ShopStatus;
  readonly closeRequestedAt: Date | null;
  readonly closedAt: Date | null;
  /** Сколько открытых заказов ещё держат бренд от закрытия (`STF-66`). */
  readonly openOrders: number;
}

/**
 * Отпуск, приостановка и закрытие бренда (этап 3.6, `STF-59`, `STF-66`, `E-08`).
 * Отпуск и закрытие — действия самого бренда; приостановка остаётся у модерации
 * (`ShopModerationService`), витрина при `SUSPENDED` отвечает `410 SHOP_SUSPENDED` (`SYS-10`).
 */
@Injectable()
export class VacationService {
  constructor(
    private readonly shopsService: ShopsService,
    private readonly shops: ShopRepository,
    private readonly orders: BrandOrdersPort,
  ) {}

  /** `POST /api/studio/vacation`: включить/запланировать отпуск или выключить его. */
  async applyVacation(actorUserId: string, body: SetVacationBody): Promise<VacationStateView> {
    const shop = await this.shopsService.getMyShop(actorUserId);
    const now = new Date();
    if (body.action === 'cancel') {
      return this.cancelVacation(shop, actorUserId);
    }
    return this.startVacation(
      shop,
      actorUserId,
      {
        from: body.from,
        to: body.to,
        mode: body.mode,
        message: normalizeMessage(body.message),
      },
      now,
    );
  }

  /**
   * `POST /api/studio/close-request`: новые заказы блокируются сразу, бренд
   * закрывается после исполнения открытых заказов (`E-08`). Повтор идемпотентен.
   */
  async requestClose(actorUserId: string): Promise<CloseRequestView> {
    const shop = await this.shopsService.getMyShop(actorUserId);
    const now = new Date();
    if (shop.status === 'CLOSED') {
      return {
        status: shop.status,
        closeRequestedAt: shop.closeRequestedAt,
        closedAt: shop.closedAt,
        openOrders: 0,
      };
    }
    assertLifecycleAllowed(shop, 'CLOSE_REQUEST');

    const openOrders = await this.orders.openOrdersCount(shop.id);
    if (openOrders > 0) {
      const closeRequestedAt = shop.closeRequestedAt ?? now;
      const updated =
        shop.closeRequestedAt === null
          ? await this.shops.applyLifecycle({
              shopId: shop.id,
              from: shop.status,
              to: shop.status,
              action: 'CLOSE_REQUEST',
              actorUserId,
              patch: { closeRequestedAt },
            })
          : shop;
      return {
        status: updated.status,
        closeRequestedAt: updated.closeRequestedAt,
        closedAt: updated.closedAt,
        openOrders,
      };
    }

    // Открытых заказов нет — закрываем сразу и снимаем окно отпуска: витрина уходит.
    const closeRequestedAt = shop.closeRequestedAt ?? now;
    const closed = await this.shops.applyLifecycle({
      shopId: shop.id,
      from: shop.status,
      to: 'CLOSED',
      action: 'CLOSE_REQUEST',
      actorUserId,
      patch: {
        closeRequestedAt,
        closedAt: now,
        vacationFrom: null,
        vacationTo: null,
        vacationMode: null,
        vacationMessage: null,
      },
    });
    return {
      status: closed.status,
      closeRequestedAt: closed.closeRequestedAt,
      closedAt: closed.closedAt,
      openOrders: 0,
    };
  }

  private async startVacation(
    shop: Shop,
    actorUserId: string,
    plan: VacationPlan,
    now: Date,
  ): Promise<VacationStateView> {
    assertLifecycleAllowed(shop, 'VACATION_SET');
    if (shop.closeRequestedAt !== null) {
      throw DomainError.conflict('SHOP_CLOSING', 'Бренд закрывается: отпуск уже недоступен', {
        shopId: shop.id,
      });
    }
    assertVacationPlan(plan, now);

    const updated = await this.shops.applyLifecycle({
      shopId: shop.id,
      from: shop.status,
      to: vacationStatusFor(plan, now),
      action: 'VACATION_SET',
      actorUserId,
      patch: {
        vacationFrom: plan.from,
        vacationTo: plan.to,
        vacationMode: plan.mode,
        vacationMessage: plan.message,
      },
    });
    return toVacationState(updated, now);
  }

  private async cancelVacation(shop: Shop, actorUserId: string): Promise<VacationStateView> {
    assertLifecycleAllowed(shop, 'VACATION_CANCEL');
    const hasWindow =
      shop.vacationFrom !== null ||
      shop.vacationTo !== null ||
      shop.vacationMode !== null ||
      shop.vacationMessage !== null;
    if (!hasWindow && shop.status === 'ACTIVE') {
      return toVacationState(shop, new Date());
    }
    const updated = await this.shops.applyLifecycle({
      shopId: shop.id,
      from: shop.status,
      to: 'ACTIVE',
      action: 'VACATION_CANCEL',
      actorUserId,
      patch: {
        vacationFrom: null,
        vacationTo: null,
        vacationMode: null,
        vacationMessage: null,
      },
    });
    return toVacationState(updated, new Date());
  }
}

function toVacationState(shop: Shop, now: Date): VacationStateView {
  return { status: shop.status, vacation: describeShopVacation(shop, now) };
}

/** Пустое сообщение покупателям — `null`: витрина не показывает пустую плашку. */
function normalizeMessage(value: string | null | undefined): string | null {
  const text = value?.trim() ?? '';
  return text.length > 0 ? text : null;
}