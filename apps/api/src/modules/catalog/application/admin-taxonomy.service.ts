import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { slugifyText, withSlugSuffix, type SlugRules } from '../../../shared/kernel/slug.js';
import { CategoryRepository } from '../domain/category.repository.js';
import {
  assertAttributeDefinitionShape,
  type AttributeValueType,
} from '../domain/product-attributes.js';
import {
  TaxonomyRepository,
  type TaxonomyDefinitionRecord,
  type TaxonomyOptionRecord,
} from '../domain/taxonomy.repository.js';
import type {
  CreateAttributeBody,
  CreateOptionBody,
  UpdateAttributeBody,
  UpdateOptionBody,
} from './dto/admin-attribute.dto.js';

/** Значение справочника в админке: с числом товаров, использующих его. */
export interface AdminAttributeOptionView {
  readonly id: string;
  readonly slug: string;
  readonly value: string;
  readonly synonyms: readonly string[];
  readonly position: number;
  readonly isActive: boolean;
  readonly usageCount: number;
}

/** Определение характеристики в админке (этап 1.2, `ADM-29`). */
export interface AdminAttributeView {
  readonly id: string;
  readonly categoryId: string;
  readonly code: string;
  readonly name: string;
  readonly help: string | null;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly isRequired: boolean;
  readonly isFilterable: boolean;
  readonly includeDescendants: boolean;
  readonly position: number;
  readonly isActive: boolean;
  readonly usageCount: number;
  readonly options: readonly AdminAttributeOptionView[];
}

/** Slug опции: формат CHECK `AttributeOption_slug_format_chk` (1–60, латиница/цифры/дефис). */
const OPTION_SLUG_RULES: SlugRules = { minLength: 1, maxLength: 60, fallback: 'znachenie' };
const MAX_OPTION_SLUG_ATTEMPTS = 20;

/**
 * Словарь характеристик из админки (этап 1.2, `ADM-29`, только `ADMIN`): определения и
 * значения-описания без деплоя. `code`/`type`/`categoryId` неизменяемы; используемое
 * определение или опцию удалить нельзя (`409 ATTRIBUTE_IN_USE`).
 */
@Injectable()
export class AdminTaxonomyService {
  constructor(
    private readonly taxonomy: TaxonomyRepository,
    private readonly categories: CategoryRepository,
  ) {}

  async list(categoryId?: string): Promise<AdminAttributeView[]> {
    const definitions = await this.taxonomy.listDefinitions(
      categoryId === undefined ? undefined : { categoryId },
    );
    if (definitions.length === 0) {
      return [];
    }
    const optionIds = definitions.flatMap((definition) =>
      definition.options.map((option) => option.id),
    );
    const [definitionCounts, optionCounts] = await Promise.all([
      this.taxonomy.countValuesByDefinition(definitions.map((definition) => definition.id)),
      this.taxonomy.countValuesByOption(optionIds),
    ]);
    return definitions.map((definition) =>
      toView(definition, definitionCounts.get(definition.id) ?? 0, optionCounts),
    );
  }

  async create(body: CreateAttributeBody): Promise<AdminAttributeView> {
    const category = await this.categories.findById(body.categoryId);
    if (!category) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }

    const unit = body.unit ?? null;
    assertAttributeDefinitionShape({
      type: body.type,
      unit,
      optionsCount: body.options.length,
      code: body.code,
    });

    const siblings = await this.taxonomy.listDefinitions({ categoryId: body.categoryId });
    if (siblings.some((definition) => definition.code === body.code)) {
      throw DomainError.conflict('ATTRIBUTE_CODE_TAKEN', 'Характеристика с таким кодом уже есть', {
        code: body.code,
      });
    }

    const options = resolveNewOptionSlugs(body.options, new Set());
    const position =
      body.position ??
      siblings.reduce((max, definition) => Math.max(max, definition.position), -1) + 1;

    const created = await this.taxonomy.createDefinition({
      categoryId: body.categoryId,
      code: body.code,
      name: body.name,
      help: body.help ?? null,
      type: body.type,
      unit,
      isRequired: body.isRequired,
      isFilterable: body.isFilterable,
      includeDescendants: body.includeDescendants,
      position,
      isActive: body.isActive,
      options,
    });
    return toView(created, 0, new Map());
  }

  async update(id: string, body: UpdateAttributeBody): Promise<AdminAttributeView> {
    const existing = await this.requireDefinition(id);
    const unit = body.unit === undefined ? existing.unit : body.unit;
    assertAttributeDefinitionShape({
      type: existing.type,
      unit,
      optionsCount: existing.options.length,
      code: existing.code,
    });

    const updated = await this.taxonomy.updateDefinition(id, {
      name: body.name,
      help: body.help,
      unit: body.unit === undefined ? undefined : unit,
      isRequired: body.isRequired,
      isFilterable: body.isFilterable,
      includeDescendants: body.includeDescendants,
      position: body.position,
      isActive: body.isActive,
    });
    if (!updated) {
      throw DomainError.notFound('ATTRIBUTE_DEFINITION_NOT_FOUND', 'Характеристика не найдена');
    }

    const [definitionCounts, optionCounts] = await Promise.all([
      this.taxonomy.countValuesByDefinition([id]),
      this.taxonomy.countValuesByOption(updated.options.map((option) => option.id)),
    ]);
    return toView(updated, definitionCounts.get(id) ?? 0, optionCounts);
  }

  async delete(id: string): Promise<void> {
    await this.requireDefinition(id);
    const usage = await this.usageOfDefinition(id);
    if (usage > 0) {
      throw DomainError.conflict('ATTRIBUTE_IN_USE', 'Характеристика используется в товарах', {
        usageCount: usage,
      });
    }
    const deleted = await this.taxonomy.deleteDefinition(id);
    if (!deleted) {
      throw DomainError.notFound('ATTRIBUTE_DEFINITION_NOT_FOUND', 'Характеристика не найдена');
    }
  }

  async createOption(
    definitionId: string,
    body: CreateOptionBody,
  ): Promise<AdminAttributeOptionView> {
    const definition = await this.requireDefinition(definitionId);
    assertOptionDictionaryAllowed(definition);

    const taken = new Set(definition.options.map((option) => option.slug));
    const slug = resolveOptionSlug(body.value, body.slug, taken);
    const position =
      body.position ??
      definition.options.reduce((max, option) => Math.max(max, option.position), -1) + 1;

    const created = await this.taxonomy.createOption(definitionId, {
      value: body.value,
      slug,
      synonyms: normalizeSynonyms(body.synonyms),
      position,
      isActive: body.isActive,
    });
    return toOptionView(created, 0);
  }

  async updateOption(
    definitionId: string,
    optionId: string,
    body: UpdateOptionBody,
  ): Promise<AdminAttributeOptionView> {
    const definition = await this.requireDefinition(definitionId);
    if (!definition.options.some((option) => option.id === optionId)) {
      throw DomainError.notFound('ATTRIBUTE_OPTION_NOT_FOUND', 'Значение справочника не найдено');
    }

    const updated = await this.taxonomy.updateOption(definitionId, optionId, {
      value: body.value,
      synonyms: body.synonyms === undefined ? undefined : normalizeSynonyms(body.synonyms),
      position: body.position,
      isActive: body.isActive,
    });
    if (!updated) {
      throw DomainError.notFound('ATTRIBUTE_OPTION_NOT_FOUND', 'Значение справочника не найдено');
    }
    return toOptionView(updated, await this.usageOfOption(optionId));
  }

  async deleteOption(definitionId: string, optionId: string): Promise<void> {
    const definition = await this.requireDefinition(definitionId);
    if (!definition.options.some((option) => option.id === optionId)) {
      throw DomainError.notFound('ATTRIBUTE_OPTION_NOT_FOUND', 'Значение справочника не найдено');
    }

    const usage = await this.usageOfOption(optionId);
    if (usage > 0) {
      throw DomainError.conflict('ATTRIBUTE_IN_USE', 'Значение справочника используется в товарах', {
        usageCount: usage,
      });
    }
    const deleted = await this.taxonomy.deleteOption(definitionId, optionId);
    if (!deleted) {
      throw DomainError.notFound('ATTRIBUTE_OPTION_NOT_FOUND', 'Значение справочника не найдено');
    }
  }

  private async requireDefinition(id: string): Promise<TaxonomyDefinitionRecord> {
    const definition = await this.taxonomy.findDefinitionById(id);
    if (!definition) {
      throw DomainError.notFound('ATTRIBUTE_DEFINITION_NOT_FOUND', 'Характеристика не найдена');
    }
    return definition;
  }

  private async usageOfDefinition(id: string): Promise<number> {
    const counts = await this.taxonomy.countValuesByDefinition([id]);
    return counts.get(id) ?? 0;
  }

  private async usageOfOption(optionId: string): Promise<number> {
    const counts = await this.taxonomy.countValuesByOption([optionId]);
    return counts.get(optionId) ?? 0;
  }
}

function assertOptionDictionaryAllowed(definition: TaxonomyDefinitionRecord): void {
  if (definition.type !== 'SELECT' && definition.type !== 'MULTISELECT') {
    throw DomainError.validation(
      'ATTRIBUTE_DEFINITION_INVALID',
      'Справочник значений допустим только у SELECT и MULTISELECT',
      { code: definition.code },
    );
  }
}

/** Синонимы — для поиска: нижний регистр, без дублей и пустых строк. */
function normalizeSynonyms(synonyms: readonly string[]): string[] {
  return [
    ...new Set(
      synonyms.map((synonym) => synonym.trim().toLowerCase()).filter((synonym) => synonym.length > 0),
    ),
  ];
}

/** Slug опции: явный проверяется на занятость, иначе строится из `value` транслитом. */
function resolveOptionSlug(
  value: string,
  explicitSlug: string | undefined,
  taken: ReadonlySet<string>,
): string {
  if (explicitSlug !== undefined) {
    if (taken.has(explicitSlug)) {
      throw DomainError.conflict('SLUG_TAKEN', 'Такой адрес значения уже занят', {
        slug: explicitSlug,
      });
    }
    return explicitSlug;
  }

  const base = slugifyText(value, OPTION_SLUG_RULES);
  for (let attempt = 1; attempt <= MAX_OPTION_SLUG_ATTEMPTS; attempt += 1) {
    const candidate = withSlugSuffix(base, attempt, OPTION_SLUG_RULES);
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  throw DomainError.conflict('SLUG_TAKEN', 'Не удалось подобрать свободный адрес значения');
}

function resolveNewOptionSlugs(
  options: readonly {
    readonly value: string;
    readonly slug?: string | undefined;
    readonly synonyms?: readonly string[] | undefined;
    readonly position?: number | undefined;
  }[],
  taken: Set<string>,
): {
  readonly value: string;
  readonly slug: string;
  readonly synonyms: readonly string[];
  readonly position: number;
  readonly isActive: boolean;
}[] {
  return options.map((option, index) => {
    const slug = resolveOptionSlug(option.value, option.slug, taken);
    taken.add(slug);
    return {
      value: option.value,
      slug,
      synonyms: normalizeSynonyms(option.synonyms ?? []),
      position: option.position ?? index,
      isActive: true,
    };
  });
}

function toView(
  definition: TaxonomyDefinitionRecord,
  usageCount: number,
  optionCounts: ReadonlyMap<string, number>,
): AdminAttributeView {
  return {
    id: definition.id,
    categoryId: definition.categoryId,
    code: definition.code,
    name: definition.name,
    help: definition.help,
    type: definition.type,
    unit: definition.unit,
    isRequired: definition.isRequired,
    isFilterable: definition.isFilterable,
    includeDescendants: definition.includeDescendants,
    position: definition.position,
    isActive: definition.isActive,
    usageCount,
    options: definition.options.map((option) =>
      toOptionView(option, optionCounts.get(option.id) ?? 0),
    ),
  };
}

function toOptionView(
  option: TaxonomyOptionRecord,
  usageCount: number,
): AdminAttributeOptionView {
  return {
    id: option.id,
    slug: option.slug,
    value: option.value,
    synonyms: option.synonyms,
    position: option.position,
    isActive: option.isActive,
    usageCount,
  };
}
