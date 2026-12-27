import type { Address, AddressInput, AddressPatch } from './address.entity.js';

/**
 * Адресная книга (этап 2 «Кабинеты v1»). Любой запрос ограничен `accountId`, поэтому
 * чужой адрес неотличим от несуществующего; инвариант «один основной адрес» держат
 * сервис и частичный уникальный индекс `Address_default_per_account_uq`.
 */
export abstract class AddressRepository {
  /** Порядок `isDefault DESC, createdAt DESC`. */
  abstract list(accountId: string): Promise<Address[]>;

  /** `null` — адреса нет или он чужой. */
  abstract findById(accountId: string, id: string): Promise<Address | null>;

  abstract count(accountId: string): Promise<number>;

  /** Создаёт адрес; `makeDefault` снимает флаг с остальных в той же транзакции. */
  abstract create(accountId: string, input: AddressInput, makeDefault: boolean): Promise<Address>;

  /** `null` — адреса нет или он чужой. */
  abstract update(accountId: string, id: string, patch: AddressPatch): Promise<Address | null>;

  /** `false` — адреса нет или он чужой; удаление основного отдаёт флаг следующему. */
  abstract remove(accountId: string, id: string): Promise<boolean>;
}
