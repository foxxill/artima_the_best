import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  MediaAsset,
  MediaDerivative,
  MediaDerivativeKind,
  MediaOwnerType,
  MediaPurpose,
  MediaStatus,
} from '../domain/media.entity.js';
import {
  MediaRepository,
  type CreatePendingMediaData,
  type FinalizeMediaData,
} from '../domain/media.repository.js';

interface DerivativeRow {
  kind: string;
  storageKey: string;
  width: number;
  height: number;
  sizeBytes: number;
}

interface MediaRow {
  id: string;
  ownerUserId: string;
  purpose: string;
  bucket: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  checksumSha256: string | null;
  status: string;
  createdAt: Date;
  derivatives: DerivativeRow[];
}

@Injectable()
export class PrismaMediaRepository extends MediaRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async createPending(data: CreatePendingMediaData): Promise<MediaAsset> {
    const row = await this.prisma.mediaAsset.create({
      data: {
        ownerUserId: data.ownerUserId,
        purpose: data.purpose,
        bucket: data.bucket,
        storageKey: data.storageKey,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
      },
      include: { derivatives: true },
    });
    return toMediaAsset(row);
  }

  async findById(id: string): Promise<MediaAsset | null> {
    const row = await this.prisma.mediaAsset.findUnique({
      where: { id },
      include: { derivatives: true },
    });
    return row ? toMediaAsset(row) : null;
  }

  async findByIds(ids: readonly string[]): Promise<MediaAsset[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.mediaAsset.findMany({
      where: { id: { in: [...ids] } },
      include: { derivatives: true },
    });
    return rows.map(toMediaAsset);
  }

  async markReady(id: string, data: FinalizeMediaData): Promise<MediaAsset> {
    const row = await this.prisma.$transaction(async (tx) => {
      // Повторная обработка перезаписывает производные, а не дублирует их.
      await tx.mediaDerivative.deleteMany({ where: { mediaId: id } });
      await tx.mediaDerivative.createMany({
        data: data.derivatives.map((derivative) => ({
          mediaId: id,
          kind: derivative.kind,
          storageKey: derivative.storageKey,
          width: derivative.width,
          height: derivative.height,
          sizeBytes: derivative.sizeBytes,
        })),
      });

      return tx.mediaAsset.update({
        where: { id },
        data: {
          status: 'READY',
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          width: data.width,
          height: data.height,
          checksumSha256: data.checksumSha256,
        },
        include: { derivatives: true },
      });
    });

    return toMediaAsset(row);
  }

  async markFailed(id: string): Promise<void> {
    await this.prisma.mediaAsset.update({ where: { id }, data: { status: 'FAILED' } });
  }

  async markDeleted(id: string): Promise<void> {
    await this.prisma.mediaAsset.update({ where: { id }, data: { status: 'DELETED' } });
  }

  async syncUsages(
    ownerUserId: string,
    ownerType: MediaOwnerType,
    ownerId: string,
    mediaIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];

    await this.prisma.$transaction(async (tx) => {
      if (unique.length > 0) {
        await tx.mediaUsage.createMany({
          data: unique.map((mediaId) => ({ mediaId, ownerUserId, ownerType, ownerId })),
          skipDuplicates: true,
        });
      }

      // `notIn: []` удаляет все использования владельца: галерея заменена на внешние URL.
      await tx.mediaUsage.deleteMany({
        where: { ownerType, ownerId, mediaId: { notIn: unique } },
      });
    });
  }

  async deleteUsagesForOwner(ownerType: MediaOwnerType, ownerId: string): Promise<void> {
    await this.prisma.mediaUsage.deleteMany({ where: { ownerType, ownerId } });
  }

  async countUsages(mediaId: string): Promise<number> {
    return this.prisma.mediaUsage.count({ where: { mediaId } });
  }

  async findPendingCleanupIds(before: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.mediaAsset.findMany({
      where: {
        status: { in: ['PENDING', 'UPLOADED', 'FAILED'] },
        createdAt: { lt: before },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    return rows.map((row) => row.id);
  }

  async findOrphanReadyIds(before: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.mediaAsset.findMany({
      where: {
        status: 'READY',
        createdAt: { lt: before },
        usages: { none: {} },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    return rows.map((row) => row.id);
  }
}

function toMediaAsset(row: MediaRow): MediaAsset {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    purpose: row.purpose as MediaPurpose,
    bucket: row.bucket,
    storageKey: row.storageKey,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    checksumSha256: row.checksumSha256,
    status: row.status as MediaStatus,
    derivatives: row.derivatives.map(toDerivative),
    createdAt: row.createdAt,
  };
}

function toDerivative(row: DerivativeRow): MediaDerivative {
  return {
    kind: row.kind as MediaDerivativeKind,
    storageKey: row.storageKey,
    width: row.width,
    height: row.height,
    sizeBytes: row.sizeBytes,
  };
}
