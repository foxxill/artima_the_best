import type { OrderStatus } from '../../api/orders-types';

export const ORDER_STATUS_LABEL: Readonly<Record<OrderStatus, string>> = {
  PENDING_PAYMENT: 'Ожидает оплаты',
  PAID: 'Оплачен',
  SHIPPED: 'Отправлен',
  COMPLETED: 'Получен',
  CANCELLED: 'Отменён',
  REFUNDED: 'Возврат',
};

export const ORDER_STATUS_CLASS: Readonly<Record<OrderStatus, string>> = {
  PENDING_PAYMENT: 'bg-amber-50 text-amber-800 border-amber-200',
  PAID: 'bg-sky-50 text-sky-800 border-sky-200',
  SHIPPED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  COMPLETED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CANCELLED: 'bg-stone-100 text-stone-600 border-stone-200',
  REFUNDED: 'bg-stone-100 text-stone-600 border-stone-200',
};