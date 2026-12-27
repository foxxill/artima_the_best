import { Injectable } from '@nestjs/common';
import { isUniqueViolation, isUniqueViolationOn } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { Prisma } from '../../../generated/prisma/client.js';
import type {
  AttributeValueType,
  JoinedAttributeRow,
  ProductAttributeRow,
} from '../domain/product-attributes.js';
import {
  TaxonomyRepository,
  type CreateAttributeDefinitionData,
  type CreateAttributeOptionData,
  type TaxonomyDefinitionRecord,
  type TaxonomyOptionRecord,
  type UpdateAttributeDefinitionData,
  type UpdateAttributeOptionData,
} from '../domain/taxonomy.repository.js';

const DEFINITION_INCLUDE = {
  category: { select: { path: true } },
  options: { orderBy: [{ position: 'asc' }, { slug: 'asc' }] },
} satisfies Prisma.AttributeDefinitionInclude;

interface OptionRow {
  id: string;
  definitionId: string;
  value: string;
  slug: string;
  synonyms: string[];
  position: number;
  isActive: boolean;
}

interface DefinitionRow {
  id: string;
  categoryId: string;
  includeDescendants: boolean;
  code: string;
  name: string;
  help: string | null;
  type: string;
  unit: string | null;
  isRequired: boolean;
  isFilterable: boolean;
  position: number;
  isActive: boolean;
  category: { path: string };
  options: OptionRow[];
}

interface JoinedRow {
  productId: string;
  definitionId: string;
  optionId: string | null;
  valueText: string | null;
  valueNumber: number | null;
  valueBool: boolean | null;
  valueLength: number | null;
  valueWidth: number | null;
  valueHeight: number | null;
  definition: { code: string; type: string };
  option: { slug: string } | null;
}

interface CountRow {
  id: string;
  count: number;
}

@Injectable()
export class PrismaTaxonomyRepository extends TaxonomyRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listDefinitions(filter?: {
    readonly categoryId?: string;
  }): Promise<TaxonomyDefinitionRecord[]> {
    const rows = await this.prisma.attributeDefinition.findMany({
      ...(filter?.categoryId ? { where: { categoryId: filter.categoryId } } : {}),
      orderBy: [{ categoryId: 'asc' }, { position: 'asc' }, { code: 'asc' }],
      include: DEFINITION_INCLUDE,
    });
    return (rows as DefinitionRow[]).map(toDefinition);
  }

  async findDefinitionById(id: string): Promise<TaxonomyDefinitionRecord | null> {
    const row = await this.prisma.attributeDefinition.findUnique({
      where: { id },
      include: DEFINITION_INCLUDE,
    });
    return row ? toDefinition(row as DefinitionRow) : null;
  }

  async createDefinition(
    data: CreateAttributeDefinitionData,
  ): Promise<TaxonomyDefinitionRecord> {
    try {
      const row = await this.prisma.attributeDefinition.create({
        data: {
          categoryId: data.categoryId,
          code: data.code,
          name: data.name,
          help: data.help,
          type: data.type,
          unit: data.unit,
          isRequired: data.isRequired,
          isFilterable: data.isFilterable,
          includeDescendants: data.includeDescendants,
          position: data.position,
          isActive: data.isActive,
          options: {
            create: data.options.map((option) => ({
              value: option.value,
              slug: option.slug,
              synonyms: [...option.synonyms],
              position: option.position,
              isActive: option.isActive,
            })),
          },
        },
        include: DEFINITION_INCLUDE,
      });
      return toDefinition(row as DefinitionRow);
    } catch (error) {
      throw mapDefinitionWriteError(error, data.code);
    }
  }

  async updateDefinition(
    id: string,
    data: UpdateAttributeDefinitionData,
  ): Promise<TaxonomyDefinitionRecord | null> {
    const existing = await this.prisma.attributeDefinition.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }
    const row = await this.prisma.attributeDefinition.update({
      where: { id },
      data: {
        name: data.name,
        help: data.help,
        unit: data.unit,
        isRequired: data.isRequired,
        isFilterable: data.isFilterable,
        includeDescendants: data.includeDescendants,
        position: data.position,
        isActive: data.isActive,
      },
      include: DEFINITION_INCLUDE,
    });
    return toDefinition(row as DefinitionRow);
  }

  async deleteDefinition(id: string): Promise<boolean> {
    try {
      const result = await this.prisma.attributeDefinition.deleteMany({ where: { id } });
      return result.count > 0;
    } catch (error) {
      throw mapForeignKeyError(error, 'Значение характеристики используется в товарах');
    }
  }

  async createOption(
    definitionId: string,
    data: CreateAttributeOptionData,
  ): Promise<TaxonomyOptionRecord> {
    try {
      const row = await this.prisma.attributeOption.create({
        data: {
          definitionId,
          value: data.value,
          slug: data.slug,
          synonyms: [...data.synonyms],
          position: data.position,
          isActive: data.isActive,
        },
      });
      return toOption(row);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw DomainError.notFound('ATTRIBUTE_DEFINITION_NOT_FOUND', 'Характеристика не найдена');
      }
      if (isUniqueViolation(error) && isUniqueViolationOn(error, 'slug')) {
        throw DomainError.conflict('SLUG_TAKEN', 'Такой адрес значения уже занят', {
          slug: data.slug,
        });
      }
      throw error;
    }
  }

  async updateOption(
    definitionId: string,
    optionId: string,
    data: UpdateAttributeOptionData,
  ): Promise<TaxonomyOptionRecord | null> {
    const existing = await this.prisma.attributeOption.findFirst({
      where: { id: optionId, definitionId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }
    const row = await this.prisma.attributeOption.update({
      where: { id: optionId },
      data: {
        value: data.value,
        synonyms: data.synonyms ? [...data.synonyms] : undefined,
        position: data.position,
        isActive: data.isActive,
      },
    });
    return toOption(row);
  }

  async deleteOption(definitionId: string, optionId: string): Promise<boolean> {
    try {
      const result = await this.prisma.attributeOption.deleteMany({
        where: { id: optionId, definitionId },
      });
      return result.count > 0;
    } catch (error) {
      throw mapForeignKeyError(error, 'Значение справочника используется в товарах');
    }
  }

  async countValuesByDefinition(
    definitionIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    if (definitionIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT pa."definitionId" AS "id", COUNT(DISTINCT pa."productId")::int AS "count"
        FROM "catalog"."ProductAttribute" pa
       WHERE pa."definitionId" IN (${Prisma.join([...definitionIds])})
       GROUP BY pa."definitionId"
    `);
    return new Map(rows.map((row) => [row.id, row.count]));
  }

  async countValuesByOption(optionIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (optionIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT pa."optionId" AS "id", COUNT(DISTINCT pa."productId")::int AS "count"
        FROM "catalog"."ProductAttribute" pa
       WHERE pa."optionId" IN (${Prisma.join([...optionIds])})
       GROUP BY pa."optionId"
    `);
    return new Map(rows.map((row) => [row.id, row.count]));
  }

  async countPublishedProductsByOption(
    optionIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    if (optionIds.length === 0) {
      return new Map();
    }
    // Витринные счётчики: только опубликованные, не скрытые и не снятые модератором товары.
    const rows = await this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT pa."optionId" AS "id", COUNT(DISTINCT pa."productId")::int AS "count"
        FROM "catalog"."ProductAttribute" pa
        JOIN "catalog"."Product" p ON p."id" = pa."productId"
       WHERE pa."optionId" IN (${Prisma.join([...optionIds])})
         AND p."status" = 'PUBLISHED'
         AND p."isHidden" = false
         AND p."moderationHiddenAt" IS NULL
       GROUP BY pa."optionId"
    `);
    return new Map(rows.map((row) => [row.id, row.count]));
  }

  async findValueRows(productId: string): Promise<ProductAttributeRow[]> {
    const rows = await this.prisma.productAttribute.findMany({
      where: { productId },
      select: {
        definitionId: true,
        optionId: true,
        valueText: true,
        valueNumber: true,
        valueBool: true,
        valueLength: true,
        valueWidth: true,
        valueHeight: true,
      },
    });
    return rows.map((row) => ({
      definitionId: row.definitionId,
      optionId: row.optionId,
      valueText: row.valueText,
      valueNumber: row.valueNumber,
      valueBool: row.valueBool,
      valueLength: row.valueLength,
      valueWidth: row.valueWidth,
      valueHeight: row.valueHeight,
    }));
  }

  async findJoinedRows(
    productIds: readonly string[],
  ): Promise<ReadonlyMap<string, JoinedAttributeRow[]>> {
    if (productIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.productAttribute.findMany({
      where: { productId: { in: [...productIds] }, definition: { isActive: true } },
      orderBy: [
        { definition: { position: 'asc' } },
        { definition: { code: 'asc' } },
        { option: { position: 'asc' } },
      ],
      select: {
        productId: true,
        definitionId: true,
        optionId: true,
        valueText: true,
        valueNumber: true,
        valueBool: true,
        valueLength: true,
        valueWidth: true,
        valueHeight: true,
        definition: { select: { code: true, type: true } },
        option: { select: { slug: true } },
      },
    });

    const grouped = new Map<string, JoinedAttributeRow[]>();
    for (const row of rows as JoinedRow[]) {
      const value: JoinedAttributeRow = {
        definitionId: row.definitionId,
        code: row.definition.code,
        type: row.definition.type as AttributeValueType,
        optionId: row.optionId,
        optionSlug: row.option?.slug ?? null,
        valueText: row.valueText,
        valueNumber: row.valueNumber,
        valueBool: row.valueBool,
        valueLength: row.valueLength,
        valueWidth: row.valueWidth,
        valueHeight: row.valueHeight,
      };
      const list = grouped.get(row.productId);
      if (list) {
        list.push(value);
      } else {
        grouped.set(row.productId, [value]);
      }
    }
    return grouped;
  }
}

function toDefinition(row: DefinitionRow): TaxonomyDefinitionRecord {
  return {
    id: row.id,
    categoryId: row.categoryId,
    categoryPath: row.category.path,
    includeDescendants: row.includeDescendants,
    code: row.code,
    name: row.name,
    help: row.help,
    type: row.type as AttributeValueType,
    unit: row.unit,
    isRequired: row.isRequired,
    isFilterable: row.isFilterable,
    isActive: row.isActive,
    position: row.position,
    options: row.options.map(toOption),
  };
}

function toOption(row: OptionRow): TaxonomyOptionRecord {
  return {
    id: row.id,
    definitionId: row.definitionId,
    value: row.value,
    slug: row.slug,
    synonyms: row.synonyms,
    position: row.position,
    isActive: row.isActive,
  };
}

/** Конфликт уникальности при создании определения: код в категории или slug опции. */
function mapDefinitionWriteError(error: unknown, code: string): unknown {
  if (isUniqueViolation(error)) {
    if (isUniqueViolationOn(error, 'slug')) {
      throw DomainError.conflict('SLUG_TAKEN', 'Такой адрес значения уже занят');
    }
    if (isUniqueViolationOn(error, 'code')) {
      throw DomainError.conflict('ATTRIBUTE_CODE_TAKEN', 'Характеристика с таким кодом уже есть', {
        code,
      });
    }
  }
  if (isForeignKeyViolation(error)) {
    throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
  }
  return error;
}

function mapForeignKeyError(error: unknown, message: string): unknown {
  if (isForeignKeyViolation(error)) {
    throw DomainError.conflict('ATTRIBUTE_IN_USE', message);
  }
  return error;
}

/** `P2003` — нарушение внешнего ключа (`ON DELETE RESTRICT` или несуществующий родитель). */
function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2003'
  );
}

