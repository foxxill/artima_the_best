import type { ProductStatus, ShopStatus } from '../../api/types';

/** Подписи для кабинета: статусы и видимость не показываем техническими кодами. */
export const SHOP_STATUS_LABEL: Readonly<Record<ShopStatus, string>> = {
  DRAFT: 'черновик',
  ACTIVE: 'активна',
  SUSPENDED: 'приостановлена',
  CLOSED: 'закрыта',
};

export const PRODUCT_STATUS_LABEL: Readonly<Record<ProductStatus, string>> = {
  DRAFT: 'черновик',
  PUBLISHED: 'опубликован',
  ARCHIVED: 'в архиве',
};
