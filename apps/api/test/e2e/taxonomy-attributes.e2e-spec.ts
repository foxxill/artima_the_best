import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';

const runId = Date.now().toString(36);
const rootSlug = `e2e-tax-root-${runId}`;
const childSlug = `e2e-tax-child-${runId}`;
const otherRootSlug = `e2e-tax-other-${runId}`;
const productSlug = `e2e-tax-product-${runId}`;

const selectCode = `select-${runId}`;
const multiCode = `multi-${runId}`;
const numberCode = `number-${runId}`;
const dimensionCode = `dim-${runId}`;

let app: INestApplication;
let prisma: PrismaService;
let rootId = '';
let childId = '';
let otherRootId = '';
let productId = '';
let selectDefinitionId = '';
let multiDefinitionId = '';
let numberDefinitionId = '';
let dimensionDefinitionId = '';
let optionFirstId = '';
let optionSecondId = '';
const definitionIds: string[] = [];

/** `[slug]` категории: `path` материализован, `depth` считается от корня. */
function categoryData(slug: string, name: string, parent?: { id: string; path: string }) {
  return {
    slug,
    name,
    parentId: parent?.id ?? null,
    path: parent ? `${parent.path}${slug}/` : `/${slug}/`,
    depth: parent ? 1 : 0,
  };
}

describe('Этап 1.1 программы: словарь характеристик и инварианты БД', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);

    const root = await prisma.category.create({
      data: categoryData(rootSlug, 'E2E корень'),
    });
    rootId = root.id;

    const child = await prisma.category.create({
      data: categoryData(childSlug, 'E2E подкатегория', { id: root.id, path: root.path }),
    });
    childId = child.id;

    const otherRoot = await prisma.category.create({
      data: categoryData(otherRootSlug, 'E2E другой корень'),
    });
    otherRootId = otherRoot.id;

    const select = await prisma.attributeDefinition.create({
      data: { categoryId: root.id, code: selectCode, name: 'Выбор', type: 'SELECT' },
    });
    const multi = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: multiCode,
        name: 'Мультивыбор',
        type: 'MULTISELECT',
      },
    });
    const numeric = await prisma.attributeDefinition.create({
      data: { categoryId: root.id, code: numberCode, name: 'Вес', type: 'NUMBER', unit: 'кг' },
    });
    const dimensions = await prisma.attributeDefinition.create({
      data: {
        categoryId: root.id,
        code: dimensionCode,
        name: 'Габариты',
        type: 'DIMENSIONS',
        unit: 'см',
      },
    });
    selectDefinitionId = select.id;
    multiDefinitionId = multi.id;
    numberDefinitionId = numeric.id;
    dimensionDefinitionId = dimensions.id;
    definitionIds.push(select.id, multi.id, numeric.id, dimensions.id);

    const [first, second] = await Promise.all([
      prisma.attributeOption.create({
        data: { definitionId: multi.id, value: 'Первый', slug: 'pervyj' },
      }),
      prisma.attributeOption.create({
        data: { definitionId: multi.id, value: 'Второй', slug: 'vtoroj' },
      }),
    ]);
    optionFirstId = first.id;
    optionSecondId = second.id;

    const product = await prisma.product.create({
      data: {
        shopId: `e2e-tax-shop-${runId}`,
        categoryId: child.id,
        slug: productSlug,
        title: 'E2E товар словаря',
        description: 'Проверка значений характеристик',
        materials: [],
        tags: [],
        imageUrls: [],
        priceFromMinor: 1000,
      },
    });
    productId = product.id;
  });

  afterAll(async () => {
    await prisma.productAttribute.deleteMany({ where: { productId } });
    await prisma.attributeDefinition.deleteMany({ where: { id: { in: definitionIds } } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.category.deleteMany({ where: { id: childId } });
    await prisma.category.deleteMany({ where: { id: { in: [rootId, otherRootId] } } });
    await app.close();
  });


  it('скалярное значение: одно на пару товар/определение (частичный уникальный индекс)', async () => {
    await prisma.productAttribute.create({
      data: { productId, definitionId: numberDefinitionId, valueNumber: 1.4 },
    });

    await expect(
      prisma.productAttribute.create({
        data: { productId, definitionId: numberDefinitionId, valueNumber: 2.1 },
      }),
    ).rejects.toThrow(/unique/i);

    const rows = await prisma.productAttribute.findMany({
      where: { productId, definitionId: numberDefinitionId },
    });
    expect(rows).toHaveLength(1);
  });

  it('MULTISELECT: несколько опций живут разными строками', async () => {
    await prisma.productAttribute.createMany({
      data: [
        { productId, definitionId: multiDefinitionId, optionId: optionFirstId },
        { productId, definitionId: multiDefinitionId, optionId: optionSecondId },
      ],
    });

    const rows = await prisma.productAttribute.findMany({
      where: { productId, definitionId: multiDefinitionId },
    });
    expect(rows).toHaveLength(2);
  });

  it('SELECT: значение — одна из опций справочника', async () => {
    const option = await prisma.attributeOption.create({
      data: { definitionId: selectDefinitionId, value: 'Вариант', slug: `variant-${runId}` },
    });

    const created = await prisma.productAttribute.create({
      data: { productId, definitionId: selectDefinitionId, optionId: option.id },
    });
    expect(created.optionId).toBe(option.id);
    await prisma.productAttribute.delete({ where: { id: created.id } });
  });

  it('форма значения: опция и текст одновременно запрещены', async () => {
    await expect(
      prisma.productAttribute.create({
        data: {
          productId,
          definitionId: multiDefinitionId,
          optionId: optionFirstId,
          valueText: 'лишний текст',
        },
      }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('габариты: неполные оси запрещены', async () => {
    await expect(
      prisma.productAttribute.create({
        data: { productId, definitionId: dimensionDefinitionId, valueLength: 10 },
      }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('габариты: три оси сохраняются', async () => {
    const created = await prisma.productAttribute.create({
      data: {
        productId,
        definitionId: dimensionDefinitionId,
        valueLength: 30,
        valueWidth: 20,
        valueHeight: 10,
      },
    });
    expect(created.valueHeight).toBe(10);
  });

  it('код определения: только латиница, цифры, дефис и подчёркивание', async () => {
    await expect(
      prisma.attributeDefinition.create({
        data: { categoryId: rootId, code: 'Плохой код', name: 'Плохой', type: 'TEXT' },
      }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('числовое определение без единицы измерения отклоняется', async () => {
    await expect(
      prisma.attributeDefinition.create({
        data: {
          categoryId: rootId,
          code: `unitless-${runId}`,
          name: 'Без единицы',
          type: 'NUMBER',
        },
      }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('одинаковый code в разных категориях допустим', async () => {
    const created = await prisma.attributeDefinition.create({
      data: {
        categoryId: otherRootId,
        code: numberCode,
        name: 'Вес (другая категория)',
        type: 'NUMBER',
        unit: 'кг',
      },
    });
    definitionIds.push(created.id);
    expect(created.code).toBe(numberCode);
  });

  it('определение в использовании удалить нельзя (FK RESTRICT)', async () => {
    await expect(
      prisma.attributeDefinition.delete({ where: { id: numberDefinitionId } }),
    ).rejects.toThrow(/foreign key/i);
  });

  it('категорию со словарём удалить нельзя (FK RESTRICT)', async () => {
    await expect(prisma.category.delete({ where: { id: otherRootId } })).rejects.toThrow(
      /foreign key/i,
    );
  });
});
