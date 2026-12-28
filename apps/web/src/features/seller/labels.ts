import type {
  ApplicationStage,
  InvitableShopRole,
  ProductStatus,
  ShopRole,
  ShopStatus,
} from '../../api/types';

/** Подписи для кабинета: статусы и видимость не показываем техническими кодами. */
export const SHOP_STATUS_LABEL: Readonly<Record<ShopStatus, string>> = {
  DRAFT: 'заявка не отправлена',
  PENDING_REVIEW: 'на проверке',
  CHANGES_REQUESTED: 'нужны уточнения',
  REJECTED: 'отклонён',
  WAITLISTED: 'в листе ожидания',
  ACTIVE: 'активен',
  SUSPENDED: 'приостановлен',
  CLOSED: 'закрыт',
  ON_VACATION: 'в отпуске',
  RESTRICTED: 'ограничен',
};

/** Стадии заявки бренда (этап 3.1, PRODUCT_MAP §5.1). */
export const APPLICATION_STAGE_LABEL: Readonly<Record<ApplicationStage, string>> = {
  DRAFT: 'черновик',
  SUBMITTED: 'подана',
  IN_REVIEW: 'на рассмотрении',
  CHANGES_REQUESTED: 'запрошены уточнения',
  APPROVED: 'одобрена',
  REJECTED: 'отклонена',
  WAITLISTED: 'в листе ожидания',
  WITHDRAWN: 'отозвана',
};

export const PRODUCT_STATUS_LABEL: Readonly<Record<ProductStatus, string>> = {
  DRAFT: 'черновик',
  PUBLISHED: 'опубликован',
  ARCHIVED: 'в архиве',
};

/** Роли команды бренда (этап 3.4, PRODUCT_MAP §4.10). */
export const SHOP_ROLE_LABEL: Readonly<Record<ShopRole, string>> = {
  SHOP_OWNER: 'Владелец',
  SHOP_ADMIN: 'Администратор',
  SHOP_CATALOG: 'Каталог',
  SHOP_ORDERS: 'Заказы',
  SHOP_FINANCE: 'Финансы',
  SHOP_VIEWER: 'Наблюдатель',
};

/** Роли, которые можно выдать приглашением: владельцем стать нельзя. */
export const INVITABLE_SHOP_ROLES: readonly InvitableShopRole[] = [
  'SHOP_ADMIN',
  'SHOP_CATALOG',
  'SHOP_ORDERS',
  'SHOP_FINANCE',
  'SHOP_VIEWER',
];

/** Подписи статусов приглашения. */
export const INVITATION_STATUS_LABEL: Readonly<Record<string, string>> = {
  PENDING: 'ожидает ответа',
  ACCEPTED: 'принято',
  DECLINED: 'отклонено',
  REVOKED: 'отозвано',
  EXPIRED: 'истекло',
};
