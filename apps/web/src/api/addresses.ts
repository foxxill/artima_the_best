import { apiRequest } from './client';
import type { Address } from './types';

/** Поля адреса: зеркалят `create-address.dto.ts` на API (этап 2 «Кабинеты v1»). */
export interface AddressInput {
  readonly recipientName: string;
  readonly phone: string;
  readonly city: string;
  readonly street: string;
  readonly building?: string | null;
  readonly apartment?: string | null;
  readonly postalCode?: string | null;
  readonly comment?: string | null;
  readonly isDefault?: boolean;
}

export type AddressPatch = Partial<AddressInput>;

/** Адреса текущего покупателя: основной идёт первым. */
export function listAddresses(): Promise<Address[]> {
  return apiRequest<Address[]>('/me/addresses');
}

/** Первый адрес становится основным автоматически; `isDefault: true` снимает флаг с других. */
export function createAddress(input: AddressInput): Promise<Address> {
  return apiRequest<Address>('/me/addresses', { method: 'POST', body: JSON.stringify(input) });
}

export function updateAddress(id: string, patch: AddressPatch): Promise<Address> {
  return apiRequest<Address>(`/me/addresses/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

/** Чужой или несуществующий адрес — `404 ADDRESS_NOT_FOUND`. */
export function deleteAddress(id: string): Promise<void> {
  return apiRequest<void>(`/me/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
