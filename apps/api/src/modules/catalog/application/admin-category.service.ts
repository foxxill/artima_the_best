import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { SearchProjection } from '../../search/index.js';
import {
  buildCategoryTree,
  type Category,
  type CategoryNode,
} from '../domain/category.entity.js';
import {
  assertCategoryMoveAllowed,
  buildCategoryPath,
  categoryDepth,
  nextSiblingPosition,
  rebuildSubtreePaths,
} from '../domain/category-tree.js';
import { CategoryRepository } from '../domain/category.repository.js';
import { ProductRepository } from '../domain/product.repository.js';
import { slugifyTitle, withSlugSuffix } from '../domain/slug.js';
import type {
  CreateCategoryBody,
  UpdateCategoryBody,
} from './dto/admin-category.dto.js';
import { CatalogService } from './catalog.service.js';

/** Узел дерева для админки: категория, число её товаров и дети. */
export interface AdminCategoryNode extends Category {
  readonly productCount: number;
  readonly children: AdminCategoryNode[];
}

/** Категория в ответе создания/правки: без детей, со счётчиком товаров. */
export interface AdminCategoryView extends Category {
  readonly productCount: number;
}

const MAX_SLUG_ATTEMPTS = 20;

/**
 * Управление таксономией из админки (этап 4 «Демо v2», только `ADMIN`):
 * создание, переименование, перенос (пересчёт `path`/`depth` поддерева одной
 * транзакцией), порядок и удаление пустых. После правок обновляет проекцию
 * поиска: снимок категорий и `ProductSearchDoc` товаров поддерева.
 */
@Injectable()
export class AdminCategoryService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly products: ProductRepository,
    private readonly projection: SearchProjection,
    private readonly catalog: CatalogService,
  ) {}

  async list(): Promise<AdminCategoryNode[]> {
    const categories = await this.categories.findAll();
    const counts = await this.products.countByCategoryIds(
      categories.map((category) => category.id),
    );
    return buildCategoryTree(categories).map((node) => withCounts(node, counts));
  }

  async create(body: CreateCategoryBody): Promise<AdminCategoryView> {
    const categories = await this.categories.findAll();
    const parentId = body.parentId ?? null;
    const parent = findParent(categories, parentId);
    const slug = this.resolveCreateSlug(categories, body);

    const created = await this.categories.create({
      slug,
      name: body.name,
      parentId,
      path: buildCategoryPath(parent, slug),
      depth: categoryDepth(parent),
      position: body.position ?? nextSiblingPosition(categories, parentId),
      isActive: body.isActive ?? true,
      seoTitle: body.seoTitle ?? null,
      seoDescription: body.seoDescription ?? null,
      heroText: body.heroText ?? null,
    });

    await this.syncCategories();
    return { ...created, productCount: 0 };
  }

  async update(id: string, body: UpdateCategoryBody): Promise<AdminCategoryView> {
    const categories = await this.categories.findAll();
    const existing = categories.find((category) => category.id === id);
    if (!existing) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }

    const nextParentId = body.parentId === undefined ? existing.parentId : body.parentId;
    assertCategoryMoveAllowed(categories, id, nextParentId);
    const nextParent = findParent(categories, nextParentId);
    const name = body.name ?? existing.name;
    const position = body.position ?? existing.position;

    const updates = rebuildSubtreePaths(categories, existing, nextParent);
    const rootUpdate = updates[0];
    if (!rootUpdate) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }
    const subtreeUpdates = updates.slice(1);

    const updated = await this.categories.updateTree(
      id,
      {
        name,
        parentId: nextParentId,
        position,
        path: rootUpdate.path,
        depth: rootUpdate.depth,
        isActive: body.isActive ?? existing.isActive,
        seoTitle: body.seoTitle === undefined ? existing.seoTitle : body.seoTitle,
        seoDescription:
          body.seoDescription === undefined ? existing.seoDescription : body.seoDescription,
        heroText: body.heroText === undefined ? existing.heroText : body.heroText,
      },
      subtreeUpdates,
    );
    if (!updated) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }

    if (name !== existing.name || nextParentId !== existing.parentId) {
      await this.syncCategories();
      await this.refreshProducts([id, ...subtreeUpdates.map((node) => node.id)]);
    } else if (
      (body.isActive !== undefined && body.isActive !== existing.isActive) ||
      (body.position !== undefined && body.position !== existing.position)
    ) {
      // Скрытие и порядок входят в снимок `search`: документы товаров не пересчитываем,
      // их исключает `SearchCategory.isActive` при чтении (этап 1.3).
      await this.syncCategories();
    }
    return { ...updated, productCount: await this.countProducts(id) };
  }

  async delete(id: string): Promise<void> {
    const categories = await this.categories.findAll();
    const existing = categories.find((category) => category.id === id);
    if (!existing) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }
    if (categories.some((category) => category.parentId === id)) {
      throw DomainError.conflict(
        'CATEGORY_NOT_EMPTY',
        'Сначала удалите или перенесите подкатегории',
        { categoryId: id },
      );
    }
    if ((await this.countProducts(id)) > 0) {
      throw DomainError.conflict('CATEGORY_NOT_EMPTY', 'В категории есть товары', {
        categoryId: id,
      });
    }
    // Словарь характеристик (этап 1.1) живёт вместе с категорией: FK `ON DELETE RESTRICT`
    // дал бы 500, поэтому проверяем заранее и отдаём понятный конфликт.
    if ((await this.categories.countAttributeDefinitions(id)) > 0) {
      throw DomainError.conflict(
        'CATEGORY_NOT_EMPTY',
        'В категории есть характеристики — сначала перенесите или удалите их',
        { categoryId: id },
      );
    }

    const deleted = await this.categories.delete(id);
    if (!deleted) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }
    try {
      await this.projection.removeCategories([existing.slug]);
    } catch {
      // Проекция не должна ломать удаление; осиротевшую строку уберёт `search:rebuild`.
    }
  }

  private resolveCreateSlug(categories: readonly Category[], body: CreateCategoryBody): string {
    const taken = new Set(categories.map((category) => category.slug));
    if (body.slug) {
      if (taken.has(body.slug)) {
        throw DomainError.conflict('SLUG_TAKEN', 'Такой адрес категории уже занят', {
          slug: body.slug,
        });
      }
      return body.slug;
    }

    const base = slugifyTitle(body.name);
    for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
      const candidate = withSlugSuffix(base, attempt);
      if (!taken.has(candidate)) {
        return candidate;
      }
    }
    throw DomainError.conflict('SLUG_TAKEN', 'Не удалось подобрать свободный адрес категории');
  }

  private async countProducts(categoryId: string): Promise<number> {
    const counts = await this.products.countByCategoryIds([categoryId]);
    return counts.get(categoryId) ?? 0;
  }

  /** Снимок категорий для фильтра поиска; ошибки проекции не ломают CRUD. */
  private async syncCategories(): Promise<void> {
    try {
      const categories = await this.categories.findAll();
      await this.projection.applyCategories(
        categories.map((category) => ({
          slug: category.slug,
          path: category.path,
          name: category.name,
          isActive: category.isActive,
          position: category.position,
        })),
      );
    } catch {
      // Восстановит `npm run search:rebuild`.
    }
  }

  /** `ProductSearchDoc` товаров поддерева: новое название и путь категории. */
  private async refreshProducts(categoryIds: readonly string[]): Promise<void> {
    try {
      const productIds = await this.products.listIdsByCategoryIds(categoryIds);
      await this.catalog.refreshSearch(productIds);
    } catch {
      // Восстановит `npm run search:rebuild`.
    }
  }
}

function findParent(categories: readonly Category[], parentId: string | null): Category | null {
  if (parentId === null) {
    return null;
  }
  const parent = categories.find((category) => category.id === parentId);
  if (!parent) {
    throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Родительская категория не найдена');
  }
  return parent;
}

function withCounts(
  node: CategoryNode,
  counts: ReadonlyMap<string, number>,
): AdminCategoryNode {
  return {
    ...node,
    productCount: counts.get(node.id) ?? 0,
    children: node.children.map((child) => withCounts(child, counts)),
  };
}