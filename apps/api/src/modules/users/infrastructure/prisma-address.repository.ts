import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { Address, AddressInput, AddressPatch } from '../domain/address.entity.js';
import { AddressRepository } from '../domain/address.repository.js';

interface AddressRow {
  id: string;
  accountId: string;
  recipientName: string;
  phone: string;
  city: string;
  street: string;
  building: string | null;
  apartment: string | null;
  postalCode: string | null;
  comment: string | null;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PrismaAddressRepository extends AddressRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(accountId: string): Promise<Address[]> {
    const rows = await this.prisma.address.findMany({
      where: { accountId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toAddress);
  }

  async findById(accountId: string, id: string): Promise<Address | null> {
    const row = await this.prisma.address.findFirst({ where: { id, accountId } });
    return row ? toAddress(row) : null;
  }

  count(accountId: string): Promise<number> {
    return this.prisma.address.count({ where: { accountId } });
  }

  async create(accountId: string, input: AddressInput, makeDefault: boolean): Promise<Address> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (makeDefault) {
          await tx.address.updateMany({
            where: { accountId, isDefault: true },
            data: { isDefault: false },
          });
        }
        const row = await tx.address.create({
          data: {
            accountId,
            recipientName: input.recipientName,
            phone: input.phone,
            city: input.city,
            street: input.street,
            building: input.building ?? null,
            apartment: input.apartment ?? null,
            postalCode: input.postalCode ?? null,
            comment: input.comment ?? null,
            isDefault: makeDefault,
          },
        });
        return toAddress(row);
      });
    } catch (error) {
      // Параллельное создание двух «основных» адресов ловит частичный уникальный индекс:
      // второй запрос сохраняет адрес, но без флага — инвариант важнее намерения.
      if (makeDefault && isUniqueViolation(error)) {
        return this.create(accountId, input, false);
      }
      throw error;
    }
  }

  async update(accountId: string, id: string, patch: AddressPatch): Promise<Address | null> {
    const { isDefault, ...fields } = patch;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({ where: { id, accountId } });
      if (!existing) {
        return null;
      }

      if (isDefault === undefined) {
        const row = await tx.address.update({ where: { id }, data: fields });
        return toAddress(row);
      }

      if (isDefault) {
        await tx.address.updateMany({
          where: { accountId, isDefault: true },
          data: { isDefault: false },
        });
        const row = await tx.address.update({ where: { id }, data: { ...fields, isDefault: true } });
        return toAddress(row);
      }

      const row = await tx.address.update({ where: { id }, data: { ...fields, isDefault: false } });
      if (existing.isDefault) {
        // Снятие флага не оставляет аккаунт без основного адреса: им становится самый новый.
        const next = await tx.address.findFirst({
          where: { accountId, isDefault: false, NOT: { id } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        if (next) {
          await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
        }
      }
      return toAddress(row);
    });
  }

  async remove(accountId: string, id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({ where: { id, accountId } });
      if (!existing) {
        return false;
      }
      await tx.address.delete({ where: { id } });
      if (existing.isDefault) {
        // Адресная книга без основного адреса ломает подстановку на checkout.
        const next = await tx.address.findFirst({
          where: { accountId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        if (next) {
          await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
        }
      }
      return true;
    });
  }
}

function toAddress(row: AddressRow): Address {
  return {
    id: row.id,
    accountId: row.accountId,
    recipientName: row.recipientName,
    phone: row.phone,
    city: row.city,
    street: row.street,
    building: row.building,
    apartment: row.apartment,
    postalCode: row.postalCode,
    comment: row.comment,
    isDefault: row.isDefault,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
