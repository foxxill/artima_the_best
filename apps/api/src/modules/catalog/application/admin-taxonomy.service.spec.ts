import { describe, expect, it, vi } from 'vitest';
import type { CategoryRepository } from '../domain/category.repository.js';
import type {
  TaxonomyDefinitionRecord,
  TaxonomyOptionRecord,
  TaxonomyRepository,
  UpdateAttributeDefinitionData,
} from '../domain/taxonomy.repository.js';
import { AdminTaxonomyService } from './admin-taxonomy.service.js';
import type { CreateAttributeBody } from './dto/admin-attribute.dto.js';

function option(
  id: string,
  slug: string,
  value: string,
  position: number,
  overrides: Partial<TaxonomyOptionRecord> = {},
): TaxonomyOptionRecord {
  return { id, definitionId: 'd1', slug, value, synonyms: [], position, isActive: true, ...overrides };
}

function definition(
  overrides: Partial<TaxonomyDefinitionRecord> = {},
): TaxonomyDefinitionRecord {
  return {
    id: 'd1',
    categoryId: 'cat-1',
    categoryPath: '/dom/',
    includeDescendants: true,
    code: 'material',
    name: 'Материал',
    help: null,
    type: 'SELECT',
    unit: null,
    isRequired: false,
    isFilterable: false,
    isActive: true,
    position: 0,
    options: [option('o1', 'hlopok', 'Хлопок', 0)],
    ...overrides,
  };
}

interface Stubs {
  taxonomy?: Partial<TaxonomyRepository>;
  categories?: Partial<CategoryRepository>;
}

function build(stubs: Stubs = {}) {
  const taxonomy = {
    listDefinitions: vi.fn(async () => [definition()]),
    findDefinitionById: vi.fn(async () => definition()),
    createDefinition: vi.fn(async (data: Parameters<TaxonomyRepository['createDefinition']>[0]) =>
      definition({
        id: 'd-new',
        code: data.code,
        name: data.name,
        type: data.type,
        unit: data.unit,
        isRequired: data.isRequired,
        isFilterable: data.isFilterable,
        includeDescendants: data.includeDescendants,
        position: data.position,
        isActive: data.isActive,
      }),
    ),
    updateDefinition: vi.fn(
      async (_id: string, data: UpdateAttributeDefinitionData) => definition({ ...data }),
    ),
    deleteDefinition: vi.fn(async () => true),
    createOption: vi.fn(
      async (_definitionId: string, data: Parameters<TaxonomyRepository['createOption']>[1]) =>
        option('o-new', data.slug, data.value, data.position, {
          synonyms: data.synonyms,
          isActive: data.isActive,
        }),
    ),
    updateOption: vi.fn(
      async (
        _definitionId: string,
        optionId: string,
        data: Parameters<TaxonomyRepository['updateOption']>[2],
      ) => option(optionId, 'hlopok', data.value ?? 'Хлопок', data.position ?? 0, {
        synonyms: data.synonyms ?? [],
        isActive: data.isActive ?? true,
      }),
    ),
    deleteOption: vi.fn(async () => true),
    countValuesByDefinition: vi.fn(async (ids: readonly string[]) =>
      new Map(ids.map((id) => [id, 0])),
    ),
    countValuesByOption: vi.fn(async (ids: readonly string[]) =>
      new Map(ids.map((id) => [id, 0])),
    ),
    countPublishedProductsByOption: vi.fn(async () => new Map<string, number>()),
    findValueRows: vi.fn(async () => []),
    findJoinedRows: vi.fn(async () => new Map()),
    ...stubs.taxonomy,
  };
  const categories = {
    findById: vi.fn(async () => ({
      id: 'cat-1',
      parentId: null,
      slug: 'dom',
      name: 'Дом',
      path: '/dom/',
      depth: 0,
      position: 0,
      isActive: true,
      seoTitle: null,
      seoDescription: null,
      heroText: null,
    })),
    ...stubs.categories,
  };

  const service = new AdminTaxonomyService(
    taxonomy as unknown as TaxonomyRepository,
    categories as unknown as CategoryRepository,
  );
  return { service, taxonomy, categories };
}

describe('AdminTaxonomyService.list', () => {
  it('отдаёт определения со счётчиками использования определений и опций', async () => {
    const { service } = build({
      taxonomy: {
        countValuesByDefinition: vi.fn(async () => new Map([['d1', 3]])),
        countValuesByOption: vi.fn(async () => new Map([['o1', 2]])),
      },
    });

    const list = await service.list();

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ code: 'material', usageCount: 3 });
    expect(list[0]?.options[0]).toMatchObject({ slug: 'hlopok', usageCount: 2 });
  });

  it('пустой словарь не тратит запросы на счётчики', async () => {
    const { service, taxonomy } = build({
      taxonomy: { listDefinitions: vi.fn(async () => []) },
    });

    await expect(service.list()).resolves.toEqual([]);
    expect(taxonomy.countValuesByDefinition).not.toHaveBeenCalled();
  });
});

describe('AdminTaxonomyService.create', () => {
  it('создаёт определение: slug опций транслитом, позиция в конец, синонимы в нижнем регистре', async () => {
    const { service, taxonomy } = build();

    const created = await service.create(
      createBody({
        type: 'MULTISELECT',
        options: [
          { value: 'Белый', synonyms: ['  White '] },
          { value: 'Синий', synonyms: [], slug: 'blue' },
        ],
      }),
    );

    expect(taxonomy.createDefinition).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryId: 'cat-1',
        code: 'cvet',
        position: 1,
        options: [
          expect.objectContaining({
            slug: 'belyy',
            synonyms: ['white'],
            position: 0,
            isActive: true,
          }),
          expect.objectContaining({ slug: 'blue', synonyms: [], position: 1, isActive: true }),
        ],
      }),
    );
    expect(created).toMatchObject({ code: 'cvet', usageCount: 0 });
  });

  it('занятый код в категории — 409 ATTRIBUTE_CODE_TAKEN без записи', async () => {
    const { service, taxonomy } = build();

    await expect(service.create(createBody({ code: 'material' }))).rejects.toMatchObject({
      code: 'ATTRIBUTE_CODE_TAKEN',
      httpStatus: 409,
    });
    expect(taxonomy.createDefinition).not.toHaveBeenCalled();
  });

  it('несуществующая категория — 404 CATEGORY_NOT_FOUND', async () => {
    const { service, categories } = build({
      categories: { findById: vi.fn(async () => null) },
    });

    await expect(service.create(createBody())).rejects.toMatchObject({
      code: 'CATEGORY_NOT_FOUND',
      httpStatus: 404,
    });
    expect(categories.findById).toHaveBeenCalledWith('cat-1');
  });

  it('NUMBER без единицы измерения и BOOL со справочником — 422 ATTRIBUTE_DEFINITION_INVALID', async () => {
    const { service, taxonomy } = build();

    await expect(service.create(createBody({ type: 'NUMBER', unit: null }))).rejects.toMatchObject(
      { code: 'ATTRIBUTE_DEFINITION_INVALID', httpStatus: 422 },
    );
    await expect(
      service.create(createBody({ type: 'BOOL', options: [{ value: 'Да', synonyms: [] }] })),
    ).rejects.toMatchObject({ code: 'ATTRIBUTE_DEFINITION_INVALID', httpStatus: 422 });
    expect(taxonomy.createDefinition).not.toHaveBeenCalled();
  });

  it('два значения с одинаковым явным slug — 409 SLUG_TAKEN', async () => {
    const { service, taxonomy } = build();

    await expect(
      service.create(
        createBody({
          options: [
            { value: 'Первый', synonyms: [], slug: 'one' },
            { value: 'Второй', synonyms: [], slug: 'one' },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: 'SLUG_TAKEN', httpStatus: 409 });
    expect(taxonomy.createDefinition).not.toHaveBeenCalled();
  });
});

describe('AdminTaxonomyService.update', () => {
  it('правка без unit сохраняет единицу числового определения', async () => {
    const numeric = definition({ id: 'd-num', code: 'ves', type: 'NUMBER', unit: 'кг', options: [] });
    const { service, taxonomy } = build({
      taxonomy: { findDefinitionById: vi.fn(async () => numeric) },
    });

    await service.update('d-num', { name: 'Вес товара' });

    expect(taxonomy.updateDefinition).toHaveBeenCalledWith('d-num', {
      name: 'Вес товара',
      help: undefined,
      unit: undefined,
      isRequired: undefined,
      isFilterable: undefined,
      includeDescendants: undefined,
      position: undefined,
      isActive: undefined,
    });
  });

  it('снять единицу у числового определения нельзя — 422', async () => {
    const numeric = definition({ id: 'd-num', code: 'ves', type: 'NUMBER', unit: 'кг', options: [] });
    const { service, taxonomy } = build({
      taxonomy: { findDefinitionById: vi.fn(async () => numeric) },
    });

    await expect(service.update('d-num', { unit: null })).rejects.toMatchObject({
      code: 'ATTRIBUTE_DEFINITION_INVALID',
      httpStatus: 422,
    });
    expect(taxonomy.updateDefinition).not.toHaveBeenCalled();
  });

  it('неизвестное определение — 404 ATTRIBUTE_DEFINITION_NOT_FOUND', async () => {
    const { service } = build({
      taxonomy: { findDefinitionById: vi.fn(async () => null) },
    });

    await expect(service.update('missing', { name: 'Имя' })).rejects.toMatchObject({
      code: 'ATTRIBUTE_DEFINITION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('AdminTaxonomyService.delete', () => {
  it('используемое определение удалить нельзя — 409 ATTRIBUTE_IN_USE', async () => {
    const { service, taxonomy } = build({
      taxonomy: {
        countValuesByDefinition: vi.fn(async () => new Map([['d1', 5]])),
      },
    });

    await expect(service.delete('d1')).rejects.toMatchObject({
      code: 'ATTRIBUTE_IN_USE',
      httpStatus: 409,
      meta: { usageCount: 5 },
    });
    expect(taxonomy.deleteDefinition).not.toHaveBeenCalled();
  });

  it('неиспользуемое определение удаляется', async () => {
    const { service, taxonomy } = build();

    await service.delete('d1');

    expect(taxonomy.deleteDefinition).toHaveBeenCalledWith('d1');
  });
});

describe('AdminTaxonomyService.options', () => {
  it('новое значение: авто-slug в конец справочника, занятый явный slug — 409', async () => {
    const { service, taxonomy } = build();

    const created = await service.createOption('d1', {
      value: 'Лён',
      synonyms: [],
      isActive: true,
    });
    expect(taxonomy.createOption).toHaveBeenCalledWith('d1', {
      value: 'Лён',
      slug: 'len',
      synonyms: [],
      position: 1,
      isActive: true,
    });
    expect(created).toMatchObject({ slug: 'len', usageCount: 0 });

    await expect(
      service.createOption('d1', { value: 'Ещё хлопок', slug: 'hlopok', synonyms: [], isActive: true }),
    ).rejects.toMatchObject({ code: 'SLUG_TAKEN', httpStatus: 409 });
  });

  it('справочник у не-SELECT типа — 422 ATTRIBUTE_DEFINITION_INVALID', async () => {
    const text = definition({ id: 'd-text', code: 'uhod', type: 'TEXT', options: [] });
    const { service, taxonomy } = build({
      taxonomy: { findDefinitionById: vi.fn(async () => text) },
    });

    await expect(
      service.createOption('d-text', { value: 'Ручная', synonyms: [], isActive: true }),
    ).rejects.toMatchObject({ code: 'ATTRIBUTE_DEFINITION_INVALID', httpStatus: 422 });
    expect(taxonomy.createOption).not.toHaveBeenCalled();
  });

  it('неизвестная опция — 404 ATTRIBUTE_OPTION_NOT_FOUND', async () => {
    const { service } = build();

    await expect(service.updateOption('d1', 'missing', { value: 'Новое' })).rejects.toMatchObject({
      code: 'ATTRIBUTE_OPTION_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(service.deleteOption('d1', 'missing')).rejects.toMatchObject({
      code: 'ATTRIBUTE_OPTION_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('используемую опцию удалить нельзя — 409 ATTRIBUTE_IN_USE', async () => {
    const { service, taxonomy } = build({
      taxonomy: { countValuesByOption: vi.fn(async () => new Map([['o1', 4]])) },
    });

    await expect(service.deleteOption('d1', 'o1')).rejects.toMatchObject({
      code: 'ATTRIBUTE_IN_USE',
      httpStatus: 409,
      meta: { usageCount: 4 },
    });
    expect(taxonomy.deleteOption).not.toHaveBeenCalled();
  });

  it('правка опции возвращает счётчик использования, удаление свободной проходит', async () => {
    const twoOptions = definition({
      options: [option('o1', 'hlopok', 'Хлопок', 0), option('o2', 'len', 'Лён', 1)],
    });
    const { service, taxonomy } = build({
      taxonomy: {
        findDefinitionById: vi.fn(async () => twoOptions),
        countValuesByOption: vi.fn(async (ids: readonly string[]) =>
          new Map(ids.map((id) => [id, id === 'o1' ? 2 : 0])),
        ),
      },
    });

    const updated = await service.updateOption('d1', 'o1', { value: 'Хлопок 100%' });
    expect(updated).toMatchObject({ id: 'o1', value: 'Хлопок 100%', usageCount: 2 });

    await service.deleteOption('d1', 'o2');
    expect(taxonomy.deleteOption).toHaveBeenCalledWith('d1', 'o2');
  });
});

function createBody(overrides: Partial<CreateAttributeBody> = {}): CreateAttributeBody {
  return {
    categoryId: 'cat-1',
    code: 'cvet',
    name: 'Цвет',
    type: 'SELECT',
    isRequired: false,
    isFilterable: false,
    includeDescendants: true,
    isActive: true,
    options: [],
    ...overrides,
  };
}
