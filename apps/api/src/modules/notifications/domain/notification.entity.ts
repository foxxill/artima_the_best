/** Типы событий ленты: четыре источника данных владельцев (ADR-0004). */
export const NOTIFICATION_TYPES = ['newProduct', 'orderStatus', 'backInStock', 'newOrder'] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Окно ленты: события старше 30 дней не показываются. */
export const NOTIFICATION_FEED_WINDOW_DAYS = 30;

/** Сколько событий отдаёт лента: без пагинации, но с ограничением. */
export const NOTIFICATION_FEED_LIMIT = 30;

/** Сколько новинок подписок просматриваем, прежде чем отфильтровать по дате подписки. */
export const NEW_PRODUCT_SCAN_LIMIT = 24;

/** Сколько восстановлений остатка просматриваем для пересечения с избранным. */
export const RESTOCK_SCAN_LIMIT = 20;

/** Элемент ленты: ссылка ведёт на страницу витрины, заказа или кабинета бренда. */
export interface NotificationItem {
  readonly id: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly body?: string;
  readonly link: string;
  readonly createdAt: Date;
}

/** Переключатели типов: выключенный тип не попадает в ленту. */
export interface NotificationPreferences {
  readonly newProduct: boolean;
  readonly orderStatus: boolean;
  readonly backInStock: boolean;
  readonly newOrder: boolean;
}

/** Строка настроек: переключатели и момент последнего просмотра ленты. */
export interface NotificationSettingRecord extends NotificationPreferences {
  readonly lastSeenAt: Date | null;
}

/** Патч настроек: не переданное поле не меняется. */
export interface NotificationPreferencesPatch {
  readonly newProduct?: boolean;
  readonly orderStatus?: boolean;
  readonly backInStock?: boolean;
  readonly newOrder?: boolean;
}

/** По умолчанию все четыре типа включены: лента не должна требовать настройки. */
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  newProduct: true,
  orderStatus: true,
  backInStock: true,
  newOrder: true,
};

/** Подписи статусов заказа в заголовке уведомления. */
export const ORDER_STATUS_LABELS: Readonly<Record<string, string>> = {
  PENDING_PAYMENT: 'ожидает оплаты',
  PAID: 'оплачен',
  SHIPPED: 'отправлен',
  COMPLETED: 'получен',
  CANCELLED: 'отменён',
  REFUNDED: 'возврат оформлен',
};
