import type { SlugRules } from '../../../shared/kernel/slug.js';

export const SHOP_STATUSES = [
  'DRAFT',
  'ACTIVE',
  'SUSPENDED',
  'CLOSED',
  'PENDING_REVIEW',
  'CHANGES_REQUESTED',
  'REJECTED',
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
}

/** Заявка бренда на допуск: одна на магазин. */
export interface BrandApplication {
  readonly shopId: string;
  readonly legalName: string;
  readonly inn: string;
  readonly contactPerson: string;
  readonly contactEmail: string;
  readonly portfolioUrls: readonly string[];
  readonly productionDescription: string;
  readonly rightsConfirmedAt: Date;
  /** Публичный текст последнего решения: его бренд видит в кабинете. */
  readonly reviewMessage: string | null;
  readonly submittedAt: Date;
  readonly updatedAt: Date;
}

export interface SaveBrandApplicationData {
  readonly shopId: string;
  readonly legalName: string;
  readonly inn: string;
  readonly contactPerson: string;
  readonly contactEmail: string;
  readonly portfolioUrls: readonly string[];
  readonly productionDescription: string;
  readonly rightsConfirmedAt: Date;
  readonly reviewMessage: string | null;
  readonly submittedAt: Date;
}

export interface ShopModerationEvent {
  readonly id: string;
  readonly shopId: string;
  readonly fromStatus: ShopStatus;
  readonly toStatus: ShopStatus;
  readonly action: string;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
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
  readonly actorUserId: string;
  /** Публичный текст решения для заявки бренда (`REQUEST_CHANGES`/`REJECT`). */
  readonly reviewMessage?: string | null;
}

/** Бренд со своей заявкой: элемент очереди модерации. */
export interface ShopWithApplication {
  readonly shop: Shop;
  readonly application: BrandApplication | null;
}

/** Бренд для страницы проверки: заявка и история решений. */
export interface ShopReview extends ShopWithApplication {
  readonly events: readonly ShopModerationEvent[];
}
