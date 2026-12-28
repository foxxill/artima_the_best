import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { BrandNote, CreateBrandNoteData } from '../domain/brand-note.entity.js';
import { BrandNoteRepository } from '../domain/brand-note.repository.js';

/** Внутренние заметки staff о бренде: `shops."BrandNote"` (этап 3.2, ADF-03). */
@Injectable()
export class PrismaBrandNoteRepository extends BrandNoteRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listByShop(shopId: string): Promise<BrandNote[]> {
    const rows = await this.prisma.brandNote.findMany({
      where: { shopId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toNote);
  }

  async create(data: CreateBrandNoteData): Promise<BrandNote> {
    const row = await this.prisma.brandNote.create({
      data: { shopId: data.shopId, authorUserId: data.authorUserId, body: data.body },
    });
    return toNote(row);
  }
}

function toNote(row: {
  id: string;
  shopId: string;
  authorUserId: string;
  body: string;
  createdAt: Date;
}): BrandNote {
  return {
    id: row.id,
    shopId: row.shopId,
    authorUserId: row.authorUserId,
    body: row.body,
    createdAt: row.createdAt,
  };
}
