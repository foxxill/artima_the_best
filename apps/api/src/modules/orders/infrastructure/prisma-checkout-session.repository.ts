import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  CheckoutAddress,
  CheckoutConsents,
  CheckoutSessionRecord,
  CheckoutSessionStatus,
  CheckoutShippingChoice,
  CheckoutStep,
  CheckoutTotals,
  CreateCheckoutSessionData,
  UpdateCheckoutSessionData,
} from '../domain/checkout-session.entity.js';
import { EMPTY_CONSENTS } from '../domain/checkout-session.entity.js';
import { CheckoutSessionRepository } from '../domain/checkout-session.repository.js';

interface SessionRow {
  id: string;
  buyerUserId: string;
  status: CheckoutSessionStatus;
  step: CheckoutStep;
  contactName: string | null;
  contactPhone: string | null;
  notes: string | null;
  address: unknown;
  shipping: unknown;
  paymentMethod: string | null;
  totals: unknown;
  consents: unknown;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PrismaCheckoutSessionRepository extends CheckoutSessionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findOpenByBuyer(buyerUserId: string): Promise<CheckoutSessionRecord | null> {
    const row = await this.prisma.checkoutSession.findFirst({
      where: { buyerUserId, status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toSession(row) : null;
  }

  async findById(id: string): Promise<CheckoutSessionRecord | null> {
    const row = await this.prisma.checkoutSession.findUnique({ where: { id } });
    return row ? toSession(row) : null;
  }

  async create(data: CreateCheckoutSessionData): Promise<CheckoutSessionRecord> {
    const row = await this.prisma.checkoutSession.create({
      data: { buyerUserId: data.buyerUserId, expiresAt: data.expiresAt },
    });
    return toSession(row);
  }

  async update(id: string, data: UpdateCheckoutSessionData): Promise<CheckoutSessionRecord> {
    const patch: Record<string, unknown> = {};
    if (data.step !== undefined) {
      patch.step = data.step;
    }
    if (data.contactName !== undefined) {
      patch.contactName = data.contactName;
    }
    if (data.contactPhone !== undefined) {
      patch.contactPhone = data.contactPhone;
    }
    if (data.notes !== undefined) {
      patch.notes = data.notes;
    }
    if (data.address !== undefined) {
      patch.address =
        data.address === null ? Prisma.DbNull : (data.address as unknown as Prisma.InputJsonValue);
    }
    if (data.shipping !== undefined) {
      patch.shipping = [...data.shipping] as unknown as Prisma.InputJsonValue;
    }
    if (data.paymentMethod !== undefined) {
      patch.paymentMethod = data.paymentMethod;
    }
    if (data.totals !== undefined) {
      patch.totals =
        data.totals === null ? Prisma.DbNull : (data.totals as unknown as Prisma.InputJsonValue);
    }
    if (data.consents !== undefined) {
      patch.consents = { ...data.consents } as unknown as Prisma.InputJsonValue;
    }
    const row = await this.prisma.checkoutSession.update({
      where: { id },
      data: patch as Prisma.CheckoutSessionUpdateInput,
    });
    return toSession(row);
  }

  async setStatus(id: string, status: CheckoutSessionStatus): Promise<void> {
    await this.prisma.checkoutSession.update({ where: { id }, data: { status } });
  }

  async listExpiredOpen(before: Date, limit: number): Promise<CheckoutSessionRecord[]> {
    const rows = await this.prisma.checkoutSession.findMany({
      where: { status: 'OPEN', expiresAt: { lt: before } },
      orderBy: { expiresAt: 'asc' },
      take: limit,
    });
    return rows.map(toSession);
  }
}

function toSession(row: SessionRow): CheckoutSessionRecord {
  return {
    id: row.id,
    buyerUserId: row.buyerUserId,
    status: row.status,
    step: row.step,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    notes: row.notes,
    address: toAddress(row.address),
    shipping: toShipping(row.shipping),
    paymentMethod: row.paymentMethod,
    totals: toTotals(row.totals),
    consents: toConsents(row.consents),
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAddress(value: unknown): CheckoutAddress | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.line !== 'string') {
    return null;
  }
  return {
    line: record.line,
    city: typeof record.city === 'string' ? record.city : null,
    region: typeof record.region === 'string' ? record.region : null,
  };
}

function toShipping(value: unknown): CheckoutShippingChoice[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const choices: CheckoutShippingChoice[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.shopId !== 'string' || typeof record.methodId !== 'string') {
      continue;
    }
    choices.push({
      shopId: record.shopId,
      methodId: record.methodId,
      address: typeof record.address === 'string' ? record.address : null,
    });
  }
  return choices;
}

function toTotals(value: unknown): CheckoutTotals | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const itemsMinor = record.itemsMinor;
  const shippingMinor = record.shippingMinor;
  const taxMinor = record.taxMinor;
  const totalMinor = record.totalMinor;
  if (
    typeof itemsMinor !== 'number' ||
    typeof shippingMinor !== 'number' ||
    typeof taxMinor !== 'number' ||
    typeof totalMinor !== 'number'
  ) {
    return null;
  }
  return { itemsMinor, shippingMinor, taxMinor, totalMinor };
}

function toConsents(value: unknown): CheckoutConsents {
  if (typeof value !== 'object' || value === null) {
    return EMPTY_CONSENTS;
  }
  const record = value as Record<string, unknown>;
  return { offer: record.offer === true, privacy: record.privacy === true };
}
