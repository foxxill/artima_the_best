import { apiRequest } from './client';
import type { Order } from './orders-types';
import type {
  AdminAccount,
  AdminAccountDetail,
  AdminAccountList,
  AdminAccountListQuery,
  AdminOrderList,
  AdminOrderListQuery,
  AdminProductItem,
  AdminProductReview,
  BrandDecisionInput,
  BrandQueueItem,
  BrandReview,
  ModerationDecisionInput,
  ModerationQueueItem,
  ModerationQueueQuery,
  ModerationReason,
  ProductModerationInput,
  ShopStatus,
  StaffMember,
  StaffRole,
} from './types';

export interface SetStaffRolesInput {
  readonly email: string;
  readonly roles: readonly StaffRole[];
}

export function listStaff(): Promise<StaffMember[]> {
  return apiRequest<StaffMember[]>('/admin/staff');
}

export function setStaffRoles(input: SetStaffRolesInput): Promise<StaffMember> {
  return apiRequest<StaffMember>('/admin/staff', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

/** Аккаунты в админке (этап 5 «Демо v2»): поиск по email, фильтры и keyset-пагинация. */
export function listAdminAccounts(
  query: AdminAccountListQuery = {},
): Promise<AdminAccountList> {
  const params = new URLSearchParams();
  const q = query.q?.trim();
  if (q) {
    params.set('q', q);
  }
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.role) {
    params.set('role', query.role);
  }
  if (query.cursor) {
    params.set('cursor', query.cursor);
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit));
  }
  const search = params.toString();
  return apiRequest<AdminAccountList>(`/admin/accounts${search ? `?${search}` : ''}`);
}

export function getAdminAccount(id: string): Promise<AdminAccountDetail> {
  return apiRequest<AdminAccountDetail>(`/admin/accounts/${encodeURIComponent(id)}`);
}

/** Блокировка и разблокировка: только `ADMIN`, иначе API отвечает `403 ROLE_REQUIRED`. */
export function setAccountStatus(
  id: string,
  status: 'ACTIVE' | 'BLOCKED',
): Promise<AdminAccount> {
  return apiRequest<AdminAccount>(`/admin/accounts/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

/** Заказы площадки в админке (этап 6 «Демо v2»): только чтение, только `ADMIN`. */
export function listAdminOrders(query: AdminOrderListQuery = {}): Promise<AdminOrderList> {
  const params = new URLSearchParams();
  const q = query.q?.trim();
  if (q) {
    params.set('q', q);
  }
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.shopId) {
    params.set('shopId', query.shopId);
  }
  if (query.buyerUserId) {
    params.set('buyerUserId', query.buyerUserId);
  }
  if (query.cursor) {
    params.set('cursor', query.cursor);
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit));
  }
  const search = params.toString();
  return apiRequest<AdminOrderList>(`/admin/orders${search ? `?${search}` : ''}`);
}

/** Детали заказа: позиции, история, доставка и трек; мутаций из админки нет. */
export function getAdminOrder(id: string): Promise<Order> {
  return apiRequest<Order>(`/admin/orders/${encodeURIComponent(id)}`);
}

export function listBrandQueue(status?: ShopStatus): Promise<BrandQueueItem[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<BrandQueueItem[]>(`/admin/shops${query}`);
}

export function getBrandReview(shopId: string): Promise<BrandReview> {
  return apiRequest<BrandReview>(`/admin/shops/${encodeURIComponent(shopId)}`);
}

export function decideBrand(shopId: string, body: BrandDecisionInput): Promise<BrandReview> {
  return apiRequest<BrandReview>(`/admin/shops/${encodeURIComponent(shopId)}/decision`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export interface AdminProductListQuery {
  readonly shopId?: string;
  /** Подстрока названия или адреса товара. */
  readonly q?: string;
  /** `true` — только скрытые модератором, `false` — только видимые. */
  readonly hidden?: boolean;
}

export function listAdminProducts(query: AdminProductListQuery = {}): Promise<AdminProductItem[]> {
  const params = new URLSearchParams();
  if (query.shopId) {
    params.set('shopId', query.shopId);
  }
  if (query.q?.trim()) {
    params.set('q', query.q.trim());
  }
  if (query.hidden !== undefined) {
    params.set('hidden', query.hidden ? 'true' : 'false');
  }
  const search = params.toString();
  return apiRequest<AdminProductItem[]>(`/admin/products${search ? `?${search}` : ''}`);
}

export function getAdminProduct(productId: string): Promise<AdminProductReview> {
  return apiRequest<AdminProductReview>(`/admin/products/${encodeURIComponent(productId)}`);
}

export function hideProduct(
  productId: string,
  body: ProductModerationInput,
): Promise<AdminProductReview> {
  return apiRequest<AdminProductReview>(`/admin/products/${encodeURIComponent(productId)}/hide`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function restoreProduct(
  productId: string,
  body: ProductModerationInput,
): Promise<AdminProductReview> {
  return apiRequest<AdminProductReview>(
    `/admin/products/${encodeURIComponent(productId)}/restore`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

/** Очередь ручной модерации (этап 2.3): сначала риск-категории, потом новые бренды. */
export function listModerationQueue(query: ModerationQueueQuery = {}): Promise<ModerationQueueItem[]> {
  const params = new URLSearchParams();
  if (query.state) {
    params.set('state', query.state);
  }
  if (query.risk) {
    params.set('risk', query.risk);
  }
  if (query.age !== undefined) {
    params.set('age', String(query.age));
  }
  if (query.shopId) {
    params.set('shopId', query.shopId);
  }
  const search = params.toString();
  return apiRequest<ModerationQueueItem[]>(`/admin/moderation/products${search ? `?${search}` : ''}`);
}

/** Словарь причин модерации: коды, подписи и поле карточки. */
export function listModerationReasons(): Promise<ModerationReason[]> {
  return apiRequest<ModerationReason[]>('/admin/moderation/products/reasons');
}

export type ModerationDecisionKind = 'take' | 'approve' | 'request-changes' | 'hide' | 'escalate';

/** Решение модератора по товару из очереди: причины — коды словаря. */
export function decideModeration(
  productId: string,
  decision: ModerationDecisionKind,
  body: ModerationDecisionInput = {},
): Promise<AdminProductReview> {
  return apiRequest<AdminProductReview>(
    `/admin/moderation/products/${encodeURIComponent(productId)}/${decision}`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}
