import { Injectable } from '@nestjs/common';
import { isUniqueViolation, isUniqueViolationOn } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { Category } from '../domain/category.entity.js';
import {
  CategoryRepository,
  type CategorySubtreeUpdate,
  type CreateCategoryData,
  type UpdateCategoryTreeData,
} from '../domain/category.repository.js';

interface CategoryRow {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  path: string;
  depth: number;
  position: number;
  isActive: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  heroText: string | null;
}

const CATEGORY_SELECT = {
  id: true,
  parentId: true,
  slug: true,
  name: true,
  path: true,
  depth: true,
  position: true,
  isActive: true,
  seoTitle: true,
  seoDescription: true,
  heroText: true,
} as const;

@Injectable()
export class PrismaCategoryRepository extends CategoryRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findAll(): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({ select: CATEGORY_SELECT });
    return rows.map(toCategory);
  }

  async findById(id: string): Promise<Category | null> {
    const row = await this.prisma.category.findUnique({
      where: { id },
      select: CATEGORY_SELECT,
    });
    return row ? toCategory(row) : null;
  }

  async findBySlug(slug: string): Promise<Category | null> {
    const row = await this.prisma.category.findUnique({
      where: { slug },
      select: CATEGORY_SELECT,
    });
    return row ? toCategory(row) : null;
  }

  async create(data: CreateCategoryData): Promise<Category> {
    try {
      const row = await this.prisma.category.create({
        data: {
          slug: data.slug,
          name: data.name,
          parentId: data.parentId,
          path: data.path,
          depth: data.depth,
          position: data.position,
          isActive: data.isActive ?? true,
          seoTitle: data.seoTitle ?? null,
          seoDescription: data.seoDescription ?? null,
          heroText: data.heroText ?? null,
        },
        select: CATEGORY_SELECT,
      });
      return toCategory(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        if (isUniqueViolationOn(error, 'slug')) {
          throw DomainError.conflict('SLUG_TAKEN', 'Такой адрес категории уже занят', {
            slug: data.slug,
          });
        }
      }
      if (isForeignKeyViolation(error)) {
        throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Родительская категория не найдена');
      }
      throw error;
    }
  }

  async updateTree(
    id: string,
    data: UpdateCategoryTreeData,
    subtree: readonly CategorySubtreeUpdate[],
  ): Promise<Category | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.category.findUnique({ where: { id }, select: { id: true } });
        if (!existing) {
          return null;
        }

        const row = await tx.category.update({
          where: { id },
          data: {
            name: data.name,
            parentId: data.parentId,
            position: data.position,
            path: data.path,
            depth: data.depth,
            isActive: data.isActive,
            seoTitle: data.seoTitle,
            seoDescription: data.seoDescription,
            heroText: data.heroText,
          },
          select: CATEGORY_SELECT,
        });

        // Потомков в реальном дереве десятки: отдельные update в одной транзакции
        // читаются проще, чем один raw-SQL с `unnest`.
        for (const node of subtree) {
          await tx.category.update({
            where: { id: node.id },
            data: { path: node.path, depth: node.depth },
          });
        }
        return toCategory(row);
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Родительская категория не найдена');
      }
      throw error;
    }
  }

  async countAttributeDefinitions(categoryId: string): Promise<number> {
    return this.prisma.attributeDefinition.count({ where: { categoryId } });
  }

  async delete(id: string): Promise<boolean> {
    try {
      const result = await this.prisma.category.deleteMany({ where: { id } });
      return result.count > 0;
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw DomainError.conflict('CATEGORY_NOT_EMPTY', 'В категории есть товары или подкатегории', {
          categoryId: id,
        });
      }
      throw error;
    }
  }
}

/** `P2003` — нарушение внешнего ключа (`ON DELETE RESTRICT` или несуществующий родитель). */
function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2003'
  );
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
    isActive: row.isActive,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    heroText: row.heroText,
  };
}
