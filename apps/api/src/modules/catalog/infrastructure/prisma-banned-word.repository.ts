import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { BannedWordRepository } from '../domain/banned-word.repository.js';

/** Словарь запрещённых слов: читается из `catalog."BannedWord"` (этап 2.2). */
@Injectable()
export class PrismaBannedWordRepository extends BannedWordRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listActiveWords(): Promise<string[]> {
    const rows = await this.prisma.bannedWord.findMany({
      where: { isActive: true },
      select: { word: true },
      orderBy: { word: 'asc' },
    });
    return rows.map((row) => row.word);
  }
}
