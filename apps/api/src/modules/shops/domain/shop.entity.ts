import type { VacationModeValue } from '../../../shared/kernel/schedule/vacation.js';
import type { SlugRules } from '../../../shared/kernel/slug.js';
import type { ApplicationChecklist } from './application-checklist.js';
import type { BrandApplication, BrandApplicationView } from './application.entity.js';

/** Режим отпуска бренда (этап 3.6, `STF-59`); значения — общий kernel-справочник. */
export type VacationMode = VacationModeValue;

export const SHOP_STATUSES = [
  'DRAFT',
  'ACTIVE',
  'SUSPENDED',
  'CLOSED',
  'PENDING_REVIEW',
  'CHANGES_REQUESTED',
  'REJECTED',
  'WAITLISTED',
  'ON_VACATION',
  'RESTRICTED',
] as const;

/** Правила адреса бренда: формат `Shop_slug_format_chk` (3–60), fallback — `brend`. */
export const SHOP_SLUG_RULES: SlugRules = {
  minLength: 3,
  maxLength: 60,
  fallback: 'brend',
};

export type ShopStatus = (typeof SHOP_STATUSES)[number];

/** Бренд: один на пользователя, доставка — фиксированный тариф и самовывоз (MVP §6.2). */
export interface Shop {
  readonly id: string;
  readonly ownerUserId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  /** Пространство бренда: публичные поля витрины (этап 5 «Демо v1»). */
  readonly story: string | null;
  readonly specialization: string | null;
  readonly productionInfo: string | null;
  readonly productionTerms: string | null;
  readonly websiteUrl: string | null;
  readonly coverUrl: string | null;
  /** Файлы `media` для логотипа и обложки: по ним синхронизируется `MediaUsage`. */
  readonly logoMediaId: string | null;
  readonly coverMediaId: string | null;
  readonly socialLinks: readonly string[];
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly contactPhone: string | null;
  readonly pickupAddress: string | null;
  readonly returnPolicy: string | null;
  readonly status: ShopStatus;
  readonly isHidden: boolean;
  /** Дата допуска бренда (этап 4.5, `CAT-14`): «новые бренды» — одобренные за 90 дней. */
  readonly approvedAt: Date | null;
  /** Отпуск бренда (этап 3.6, `STF-59`): окно, режим и сообщение покупателям. */
  readonly vacationFrom: Date | null;
  readonly vacationTo: Date | null;
  readonly vacationMode: VacationMode | null;
  readonly vacationMessage: string | null;
  /** Запрос закрытия (`STF-66`): новые заказы блокируются сразу. */
  readonly closeRequestedAt: Date | null;
  readonly closedAt: Date | null;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateShopData {
  readonly ownerUserId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly story: string | null;
  readonly specialization: string | null;
  readonly productionInfo: string | null;
  readonly productionTerms: string | null;
  readonly websiteUrl: string | null;
  readonly coverUrl: string | null;
  readonly logoMediaId: string | null;
  readonly coverMediaId: string | null;
  readonly socialLinks: readonly string[];
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly contactPhone: string | null;
  readonly pickupAddress: string | null;
  readonly returnPolicy: string | null;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
}

/** `undefined` — не менять; `null` — очистить. */
export interface UpdateShopPatch {
  readonly name?: string;
  readonly description?: string | null;
  readonly story?: string | null;
  readonly specialization?: string | null;
  readonly productionInfo?: string | null;
  readonly productionTerms?: string | null;
  readonly websiteUrl?: string | null;
  readonly coverUrl?: string | null;
  /** Новый файл логотипа/обложки: `logoUrl`/`coverUrl` сервис берёт из `media`. */
  readonly logoMediaId?: string;
  readonly coverMediaId?: string;
  readonly socialLinks?: readonly string[];
  readonly city?: string | null;
  readonly logoUrl?: string | null;
  readonly contactPhone?: string | null;
  readonly pickupAddress?: string | null;
  readonly returnPolicy?: string | null;
  readonly shippingPriceMinor?: number;
  readonly pickupAvailable?: boolean;
  /** Отпуск и закрытие (этап 3.6): `undefined` — не менять, `null` — очистить. */
  readonly vacationFrom?: Date | null;
  readonly vacationTo?: Date | null;
  readonly vacationMode?: VacationMode | null;
  readonly vacationMessage?: string | null;
  readonly closeRequestedAt?: Date | null;
  readonly closedAt?: Date | null;
  /** Дата допуска бренда (этап 4.5): ставится решением `APPROVE`. */
  readonly approvedAt?: Date | null;
}

export interface ShopModerationEvent {
  readonly id: string;
  readonly shopId: string;
  readonly fromStatus: ShopStatus;
  readonly toStatus: ShopStatus;
  readonly action: string;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  /** Код причины из словаря `ApplicationReason` (этап 3.2, ADF-02). */
  readonly reasonCode: string | null;
  /** Чек-лист критериев заявки на момент решения (этап 3.2, ADM-03). */
  readonly checklist: ApplicationChecklist | null;
  readonly actorUserId: string;
  readonly createdAt: Date;
}

export interface ShopModerationTransitionInput {
  readonly shopId: string;
  readonly from: ShopStatus;
  readonly to: ShopStatus;
  readonly action: string;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  readonly reasonCode?: string | null;
  readonly checklist?: ApplicationChecklist | null;
  readonly actorUserId: string;
  /** Поля, которые меняются вместе со статусом (этап 4.5: `approvedAt` на `APPROVE`). */
  readonly patch?: UpdateShopPatch;
}

/**
 * Запись жизненного цикла бренда (этап 3.6): смена статуса (или тот же статус),
 * поля отпуска/закрытия и событие в журнал — одной транзакцией.
 */
export interface ShopLifecycleInput {
  readonly shopId: string;
  readonly from: ShopStatus;
  readonly to: ShopStatus;
  readonly action: string;
  readonly actorUserId: string;
  readonly patch: UpdateShopPatch;
}

/** Бренд со своей заявкой: элемент очереди модерации. */
export interface ShopWithApplication {
  readonly shop: Shop;
  readonly application: BrandApplication | null;
}

/** Бренд для страницы проверки: заявка с перепиской и история решений. */
export interface ShopReview extends ShopWithApplication {
  readonly application: BrandApplicationView | null;
  readonly events: readonly ShopModerationEvent[];
}
