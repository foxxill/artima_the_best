import type { ApplicationStage, ProductStatus, ShopStatus } from '../../api/types';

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
