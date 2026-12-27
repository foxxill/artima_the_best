import type { Address } from '../api/types';

/**
 * Адрес одной строкой для поля `delivery[].address` при checkout (этап 2 «Кабинеты v1»).
 * Контракт `POST /api/checkout` не меняется: в заказ уходит текст адреса, а не id.
 */
export function formatAddressLine(
  address: Pick<Address, 'city' | 'street' | 'building' | 'apartment' | 'postalCode'>,
): string {
  const head = [address.city, address.street].filter(Boolean).join(', ');
  const extras = [
    address.building ? `д. ${address.building}` : '',
    address.apartment ? `кв. ${address.apartment}` : '',
    address.postalCode ?? '',
  ].filter((part) => part.length > 0);
  return extras.length > 0 ? `${head}, ${extras.join(', ')}` : head;
}
