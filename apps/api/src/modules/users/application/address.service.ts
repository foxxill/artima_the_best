import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { Address, AddressInput, AddressPatch } from '../domain/address.entity.js';
import { AddressRepository } from '../domain/address.repository.js';

/** Лимит адресной книги: проверяется сервисом, уникальность основного — индексом БД. */
export const ADDRESS_LIMIT = 10;

/**
 * Адресная книга покупателя (этап 2 «Кабинеты v1»). Адреса принадлежат только текущему
 * аккаунту; первый адрес становится основным, флаг «основной» всегда ровно один.
 */
@Injectable()
export class AddressService {
  constructor(private readonly addresses: AddressRepository) {}

  list(accountId: string): Promise<Address[]> {
    return this.addresses.list(accountId);
  }

  /** Первый адрес становится основным; `isDefault: true` снимает флаг с остальных. */
  async create(accountId: string, input: AddressInput & { isDefault?: boolean }): Promise<Address> {
    const count = await this.addresses.count(accountId);
    if (count >= ADDRESS_LIMIT) {
      throw DomainError.conflict(
        'ADDRESS_LIMIT',
        `Не больше ${ADDRESS_LIMIT} адресов: удалите ненужные`,
        { limit: ADDRESS_LIMIT },
      );
    }

    const { isDefault, ...fields } = input;
    return this.addresses.create(accountId, fields, count === 0 || isDefault === true);
  }

  async update(accountId: string, id: string, patch: AddressPatch): Promise<Address> {
    const updated = await this.addresses.update(accountId, id, patch);
    if (!updated) {
      throw DomainError.notFound('ADDRESS_NOT_FOUND', 'Адрес не найден');
    }
    return updated;
  }

  async remove(accountId: string, id: string): Promise<void> {
    const removed = await this.addresses.remove(accountId, id);
    if (!removed) {
      throw DomainError.notFound('ADDRESS_NOT_FOUND', 'Адрес не найден');
    }
  }
}
