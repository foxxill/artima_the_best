import { Injectable } from '@nestjs/common';
import { isUniqueViolationOn } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type {
  CreateSelectionData,
  EditorialSelection,
  EditorialSelectionStatus,
  EditorialSelectionTarget,
  UpdateSelectionData,
} from '../domain/selection.entity.js';
import { SelectionRepository } from '../domain/selection.repository.js';

interface SelectionRow {
  id: string;
  targetType: string;
  targetId: string;
  collectionId: string | null;
  status: string;
  expiresAt: Date;
  createdByUserId: string;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const TARGETS: readonly EditorialSelectionTarget[] = ['PRODUCT', 'BRAND'];
const STATUSES: readonly EditorialSelectionStatus[] = ['ACTIVE', 'EXPIRED', 'REVOKED'];

@Injectable()
export class PrismaSelectionRepository extends SelectionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listAll(): Promise<EditorialSelection[]> {
    const rows = await this.prisma.editorialSelection.findMany({
      orderBy: [{ status: 'asc' }, { expiresAt: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toSelection);
  }

  async findById(id: string): Promise<EditorialSelection | null> {
    const row = await this.prisma.editorialSelection.findUnique({ where: { id } });
    return row ? toSelection(row) : null;
  }

  async findActiveByTarget(
    targetType: EditorialSelectionTarget,
    targetId: string,
  ): Promise<EditorialSelection | null> {
    const row = await this.prisma.editorialSelection.findFirst({
      where: { targetType, targetId, status: 'ACTIVE' },
    });
    return row ? toSelection(row) : null;
  }

  async findActiveByTargets(
    targetType: EditorialSelectionTarget,
    targetIds: readonly string[],
  ): Promise<EditorialSelection[]> {
    const unique = [...new Set(targetIds)];
    if (unique.length === 0) {
      return [];
    }
    const rows = await this.prisma.editorialSelection.findMany({
      where: { targetType, targetId: { in: unique }, status: 'ACTIVE' },
    });
    return rows.map(toSelection);
  }

  async create(data: CreateSelectionData): Promise<EditorialSelection> {
    try {
      const row = await this.prisma.editorialSelection.create({
        data: {
          targetType: data.targetType,
          targetId: data.targetId,
          collectionId: data.collectionId,
          expiresAt: data.expiresAt,
          createdByUserId: data.createdByUserId,
        },
      });
      return toSelection(row);
    } catch (error) {
      // Активная метка на объект одна — частичный уникальный индекс `EditorialSelection_active_uq`.
      if (isUniqueViolationOn(error, 'EditorialSelection_active_uq')) {
        throw DomainError.conflict(
          'SELECTION_ALREADY_ACTIVE',
          'У объекта уже есть активная метка «Выбор редакции»',
        );
      }
      throw error;
    }
  }

  async update(id: string, data: UpdateSelectionData): Promise<EditorialSelection | null> {
    try {
      const row = await this.prisma.editorialSelection.update({
        where: { id },
        data: {
          ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt } : {}),
          ...(data.collectionId !== undefined ? { collectionId: data.collectionId } : {}),
        },
      });
      return toSelection(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  async revoke(id: string, revokedAt: Date): Promise<EditorialSelection | null> {
    try {
      const row = await this.prisma.editorialSelection.update({
        where: { id },
        data: { status: 'REVOKED', revokedAt },
      });
      return toSelection(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  expireDue(now: Date): Promise<EditorialSelection[]> {
    return this.prisma.$transaction(async (tx) => {
      const due = await tx.editorialSelection.findMany({
        where: { status: 'ACTIVE', expiresAt: { lte: now } },
        orderBy: { expiresAt: 'asc' },
      });
      if (due.length === 0) {
        return [];
      }
      await tx.editorialSelection.updateMany({
        where: { id: { in: due.map((row) => row.id) }, status: 'ACTIVE' },
        data: { status: 'EXPIRED' },
      });
      return due.map((row) => toSelection({ ...row, status: 'EXPIRED' }));
    });
  }
}

function toSelection(row: SelectionRow): EditorialSelection {
  return {
    id: row.id,
    targetType: TARGETS.includes(row.targetType as EditorialSelectionTarget)
      ? (row.targetType as EditorialSelectionTarget)
      : 'PRODUCT',
    targetId: row.targetId,
    collectionId: row.collectionId,
    status: STATUSES.includes(row.status as EditorialSelectionStatus)
      ? (row.status as EditorialSelectionStatus)
      : 'ACTIVE',
    expiresAt: row.expiresAt,
    createdByUserId: row.createdByUserId,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Prisma `P2025`: запись для `update` не найдена. */
function isRecordNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2025'
  );
}
