import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { Category } from '../domain/category.entity.js';
import { CategoryRepository } from '../domain/category.repository.js';

interface CategoryRow {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  path: string;
  depth: number;
  position: number;
}

@Injectable()
export class PrismaCategoryRepository extends CategoryRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findAll(): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({
      select: { id: true, parentId: true, slug: true, name: true, path: true, depth: true, position: true },
    });
    return rows.map(toCategory);
  }

  async findById(id: string): Promise<Category | null> {
    const row = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true, parentId: true, slug: true, name: true, path: true, depth: true, position: true },
    });
    return row ? toCategory(row) : null;
  }

  async findBySlug(slug: string): Promise<Category | null> {
    const row = await this.prisma.category.findUnique({
      where: { slug },
      select: { id: true, parentId: true, slug: true, name: true, path: true, depth: true, position: true },
    });
    return row ? toCategory(row) : null;
  }
}

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    parentId: row.parentId,
    slug: row.slug,
    name: row.name,
    path: row.path,
    depth: row.depth,
    position: row.position,
  };
}
