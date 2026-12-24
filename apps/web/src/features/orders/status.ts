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
  PENDING_PAYMENT: 'bg-status-pending-bg text-status-pending-text border-status-pending-border',
  PAID: 'bg-status-info-bg text-status-info-text border-status-info-border',
  SHIPPED: 'bg-status-progress-bg text-status-progress-text border-status-progress-border',
  COMPLETED: 'bg-status-success-bg text-status-success-text border-status-success-border',
  CANCELLED: 'bg-status-muted-bg text-status-muted-text border-status-muted-border',
  REFUNDED: 'bg-status-muted-bg text-status-muted-text border-status-muted-border',
};