import type { OrderStatus } from '../../api/orders-types';
import { ORDER_STATUS_CLASS, ORDER_STATUS_LABEL } from './status';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${ORDER_STATUS_CLASS[status]}`}
    >
      {ORDER_STATUS_LABEL[status]}
    </span>
  );
}