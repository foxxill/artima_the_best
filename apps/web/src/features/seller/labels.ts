import type { ProductStatus, ShopStatus } from '../../api/types';

/** Подписи для кабинета: статусы и видимость не показываем техническими кодами. */
export const SHOP_STATUS_LABEL: Readonly<Record<ShopStatus, string>> = {
  DRAFT: 'заявка не отправлена',
  PENDING_REVIEW: 'на проверке',
  CHANGES_REQUESTED: 'нужны уточнения',
  REJECTED: 'отклонён',
  ACTIVE: 'активен',
  SUSPENDED: 'приостановлен',
  CLOSED: 'закрыт',
};

export const PRODUCT_STATUS_LABEL: Readonly<Record<ProductStatus, string>> = {
  DRAFT: 'черновик',
  PUBLISHED: 'опубликован',
  ARCHIVED: 'в архиве',
};
