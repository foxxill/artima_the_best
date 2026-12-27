import { describe, expect, it, vi } from 'vitest';
import type { Address, AddressInput } from '../domain/address.entity.js';
import type { AddressRepository } from '../domain/address.repository.js';
import { ADDRESS_LIMIT, AddressService } from './address.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function address(id: string, overrides: Partial<Address> = {}): Address {
  return {
    id,
    accountId: 'user-1',
    recipientName: 'Анна',
    phone: '+7 900 000-00-00',
    city: 'Москва',
    street: 'Тверская, 1',
    building: null,
    apartment: null,
    postalCode: null,
    comment: null,
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const input: AddressInput = {
  recipientName: 'Анна',
  phone: '+7 900 000-00-00',
  city: 'Москва',
  street: 'Тверская, 1',
};

function build(stubs: Partial<AddressRepository> = {}) {
  const addresses = {
    list: vi.fn(async () => [] as Address[]),
    findById: vi.fn(async () => null as Address | null),
    count: vi.fn(async () => 0),
    create: vi.fn(async () => address('a1', { isDefault: true })),
    update: vi.fn(async () => address('a1')),
    remove: vi.fn(async () => true),
    ...stubs,
  };

  const service = new AddressService(addresses as unknown as AddressRepository);
  return { service, addresses };
}

describe('AddressService.create', () => {
  it('первый адрес становится основным', async () => {
    const { service, addresses } = build();

    await service.create('user-1', input);

    expect(addresses.create).toHaveBeenCalledWith('user-1', input, true);
  });

  it('второй адрес без флага не становится основным', async () => {
    const { service, addresses } = build({ count: vi.fn(async () => 1) });

    await service.create('user-1', input);

    expect(addresses.create).toHaveBeenCalledWith('user-1', input, false);
  });

  it('`isDefault: true` снимает флаг с остальных и не попадает в поля адреса', async () => {
    const { service, addresses } = build({ count: vi.fn(async () => 2) });

    await service.create('user-1', { ...input, isDefault: true });

    expect(addresses.create).toHaveBeenCalledWith('user-1', input, true);
  });

  it(`больше ${ADDRESS_LIMIT} адресов — 409 ADDRESS_LIMIT`, async () => {
    const { service, addresses } = build({ count: vi.fn(async () => ADDRESS_LIMIT) });

    await expect(service.create('user-1', input)).rejects.toMatchObject({
      code: 'ADDRESS_LIMIT',
      httpStatus: 409,
    });
    expect(addresses.create).not.toHaveBeenCalled();
  });
});

describe('AddressService.update', () => {
  it('правит адрес текущего аккаунта', async () => {
    const updated = address('a1', { city: 'Тверь' });
    const { service, addresses } = build({ update: vi.fn(async () => updated) });

    expect(await service.update('user-1', 'a1', { city: 'Тверь' })).toBe(updated);
    expect(addresses.update).toHaveBeenCalledWith('user-1', 'a1', { city: 'Тверь' });
  });

  it('чужой или несуществующий адрес — 404 ADDRESS_NOT_FOUND', async () => {
    const { service, addresses } = build({ update: vi.fn(async () => null) });

    await expect(service.update('user-1', 'alien', { city: 'Тверь' })).rejects.toMatchObject({
      code: 'ADDRESS_NOT_FOUND',
      httpStatus: 404,
    });
    expect(addresses.update).toHaveBeenCalledWith('user-1', 'alien', { city: 'Тверь' });
  });
});

describe('AddressService.remove', () => {
  it('удаляет адрес текущего аккаунта', async () => {
    const { service, addresses } = build();

    await service.remove('user-1', 'a1');

    expect(addresses.remove).toHaveBeenCalledWith('user-1', 'a1');
  });

  it('удаление отсутствующего или чужого адреса — 404 ADDRESS_NOT_FOUND', async () => {
    const { service } = build({ remove: vi.fn(async () => false) });

    await expect(service.remove('user-1', 'alien')).rejects.toMatchObject({
      code: 'ADDRESS_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('AddressService.list', () => {
  it('отдаёт адреса текущего аккаунта без дополнительных фильтров', async () => {
    const rows = [address('a1', { isDefault: true }), address('a2')];
    const { service, addresses } = build({ list: vi.fn(async () => rows) });

    expect(await service.list('user-1')).toEqual(rows);
    expect(addresses.list).toHaveBeenCalledWith('user-1');
  });
});
