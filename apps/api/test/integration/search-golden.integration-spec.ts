import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;

interface GoldenChip {
  readonly code: string;
  readonly values: readonly string[];
}

interface GoldenQuery {
  readonly q: string;
  readonly normalized: string;
  readonly intent: 'PRODUCT' | 'BRAND' | 'MATERIAL' | 'GIFT' | 'INFO';
  readonly chips: readonly GoldenChip[];
}

const CHIP = (code: string, values: readonly string[]): GoldenChip => ({ code, values });
const PRICE_MAX = (): GoldenChip => ({ code: 'price', values: ['max'] });

/**
 * Golden set этапа 5.1 (`AI-F03`, `AI-F04`, `AI-F08`): ≥50 запросов по всем шести
 * категориям витрины, включая транслит «ceramika» → «керамика», опечатки, цену,
 * подарок, вопрос и бренд. Ожидания — нормализованный текст, намерение и чипы.
 */
const GOLDEN_SET: readonly GoldenQuery[] = [
  { q: 'ceramika', normalized: 'керамика', intent: 'MATERIAL', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'keramika', normalized: 'керамика', intent: 'MATERIAL', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'pled', normalized: 'плед', intent: 'PRODUCT', chips: [CHIP('category', ['pledy'])] },
  { q: 'pledy', normalized: 'плед', intent: 'PRODUCT', chips: [CHIP('category', ['pledy'])] },
  { q: 'svecha', normalized: 'свеча', intent: 'PRODUCT', chips: [CHIP('category', ['svechi'])] },
  { q: 'vaza', normalized: 'ваза', intent: 'PRODUCT', chips: [] },
  { q: 'синяя керамическая ваза', normalized: 'синяя керамика ваза', intent: 'PRODUCT', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika']), CHIP('color', ['sinij'])] },
  { q: 'синяя керамическая ваза до 100', normalized: 'синяя керамика ваза до 100', intent: 'PRODUCT', chips: [PRICE_MAX(), CHIP('category', ['keramika']), CHIP('material', ['keramika']), CHIP('color', ['sinij'])] },
  { q: 'подарок маме до 80', normalized: 'подарок маме до 80', intent: 'GIFT', chips: [PRICE_MAX()] },
  { q: 'подарок подруге керамика', normalized: 'подарок подруге керамика', intent: 'GIFT', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'как ухаживать за керамикой', normalized: 'как ухаживать за керамика', intent: 'INFO', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'доставка и возврат', normalized: 'доставка и возврат', intent: 'INFO', chips: [] },
  { q: 'бренд керамика', normalized: 'бренд керамика', intent: 'BRAND', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'мастерская анны', normalized: 'мастерская анны', intent: 'BRAND', chips: [] },
  { q: 'керамика', normalized: 'керамика', intent: 'MATERIAL', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'лен', normalized: 'лен', intent: 'MATERIAL', chips: [CHIP('material', ['len'])] },
  { q: 'шерсть', normalized: 'шерсть', intent: 'MATERIAL', chips: [CHIP('material', ['sherst'])] },
  { q: 'дерево', normalized: 'дерево', intent: 'MATERIAL', chips: [CHIP('material', ['derevo'])] },
  { q: 'стекло', normalized: 'стекло', intent: 'MATERIAL', chips: [CHIP('material', ['steklo'])] },
  { q: 'синяя ваза', normalized: 'синяя ваза', intent: 'PRODUCT', chips: [CHIP('color', ['sinij'])] },
  { q: 'белая керамика', normalized: 'белая керамика', intent: 'PRODUCT', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika']), CHIP('color', ['belyj'])] },
  { q: 'зеленое стекло', normalized: 'зеленое стекло', intent: 'PRODUCT', chips: [CHIP('material', ['steklo']), CHIP('color', ['zelenyj'])] },
  { q: 'пледы', normalized: 'плед', intent: 'PRODUCT', chips: [CHIP('category', ['pledy'])] },
  { q: 'шерстяной плед', normalized: 'шерсть плед', intent: 'PRODUCT', chips: [CHIP('category', ['pledy']), CHIP('material', ['sherst'])] },
  { q: 'льняное платье', normalized: 'лен платье', intent: 'PRODUCT', chips: [CHIP('material', ['len'])] },
  { q: 'деревянная шкатулка', normalized: 'дерево шкатулка', intent: 'PRODUCT', chips: [CHIP('material', ['derevo'])] },
  { q: 'стеклянная ваза', normalized: 'стекло ваза', intent: 'PRODUCT', chips: [CHIP('material', ['steklo'])] },
  { q: 'украшения', normalized: 'украшение', intent: 'PRODUCT', chips: [CHIP('category', ['ukrasheniya'])] },
  { q: 'светильник', normalized: 'лампа', intent: 'PRODUCT', chips: [CHIP('category', ['lampy'])] },
  { q: 'торшер', normalized: 'лампа', intent: 'PRODUCT', chips: [CHIP('category', ['lampy'])] },
  { q: 'кружка', normalized: 'чашка', intent: 'PRODUCT', chips: [CHIP('category', ['chashki'])] },
  { q: 'чашка керамическая', normalized: 'чашка керамика', intent: 'PRODUCT', chips: [CHIP('category', ['chashki']), CHIP('material', ['keramika'])] },
  { q: 'посуда', normalized: 'посуда', intent: 'PRODUCT', chips: [CHIP('category', ['posuda'])] },
  { q: 'ваза до 100', normalized: 'ваза до 100', intent: 'PRODUCT', chips: [PRICE_MAX()] },
  { q: 'ваза от 500 до 1000', normalized: 'ваза от 500 до 1000', intent: 'PRODUCT', chips: [CHIP('price', ['min', 'max'])] },
  { q: 'плед 10к', normalized: 'плед 10к', intent: 'PRODUCT', chips: [PRICE_MAX(), CHIP('category', ['pledy'])] },
  { q: 'плед 3000 руб', normalized: 'плед 3000 руб', intent: 'PRODUCT', chips: [PRICE_MAX(), CHIP('category', ['pledy'])] },
  { q: 'керамика до 500', normalized: 'керамика до 500', intent: 'PRODUCT', chips: [PRICE_MAX(), CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'пледы шерстяные', normalized: 'плед шерсть', intent: 'PRODUCT', chips: [CHIP('category', ['pledy']), CHIP('material', ['sherst'])] },
  { q: 'украшение', normalized: 'украшение', intent: 'PRODUCT', chips: [CHIP('category', ['ukrasheniya'])] },
  { q: 'одежда', normalized: 'одежда', intent: 'PRODUCT', chips: [CHIP('category', ['odezhda'])] },
  { q: 'свечи', normalized: 'свеча', intent: 'PRODUCT', chips: [CHIP('category', ['svechi'])] },
  { q: 'свеча восковая', normalized: 'свеча восковая', intent: 'PRODUCT', chips: [CHIP('category', ['svechi'])] },
  { q: 'лампа', normalized: 'лампа', intent: 'PRODUCT', chips: [CHIP('category', ['lampy'])] },
  { q: 'чашка', normalized: 'чашка', intent: 'PRODUCT', chips: [CHIP('category', ['chashki'])] },
  { q: 'посуда керамическая', normalized: 'посуда керамика', intent: 'PRODUCT', chips: [CHIP('category', ['posuda']), CHIP('material', ['keramika'])] },
  { q: 'керамик ваза', normalized: 'керамика ваза', intent: 'PRODUCT', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'керамическа ваза', normalized: 'керамика ваза', intent: 'PRODUCT', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika'])] },
  { q: 'пледы до 2000', normalized: 'плед до 2000', intent: 'PRODUCT', chips: [PRICE_MAX(), CHIP('category', ['pledy'])] },
  { q: 'белый плед из шерсти', normalized: 'белый плед из шерсть', intent: 'PRODUCT', chips: [CHIP('category', ['pledy']), CHIP('material', ['sherst']), CHIP('color', ['belyj'])] },
  { q: 'зеленая керамика', normalized: 'зеленая керамика', intent: 'PRODUCT', chips: [CHIP('category', ['keramika']), CHIP('material', ['keramika']), CHIP('color', ['zelenyj'])] },
  { q: 'синий', normalized: 'синий', intent: 'PRODUCT', chips: [CHIP('color', ['sinij'])] },
  { q: 'платья', normalized: 'платье', intent: 'PRODUCT', chips: [] },
  { q: 'вазы', normalized: 'ваза', intent: 'PRODUCT', chips: [] },
  { q: 'чашки', normalized: 'чашка', intent: 'PRODUCT', chips: [CHIP('category', ['chashki'])] },
];

const CATEGORIES = [
  { slug: 'odezhda', name: 'Одежда' },
  { slug: 'keramika', name: 'Керамика' },
  { slug: 'pledy', name: 'Пледы' },
  { slug: 'ukrasheniya', name: 'Украшения' },
  { slug: 'posuda', name: 'Посуда' },
  { slug: 'svechi', name: 'Свечи' },
  { slug: 'lampy', name: 'Лампы' },
  { slug: 'chashki', name: 'Чашки' },
] as const;

const MATERIAL_OPTIONS = [
  { slug: 'keramika', value: 'Керамика', synonyms: ['керамическая', 'керамический'] },
  { slug: 'len', value: 'Лён', synonyms: ['льняной', 'льняная', 'льняное'] },
  { slug: 'sherst', value: 'Шерсть', synonyms: ['шерстяной', 'шерстяная', 'шерстяные'] },
  { slug: 'derevo', value: 'Дерево', synonyms: ['деревянный', 'деревянная'] },
  { slug: 'steklo', value: 'Стекло', synonyms: ['стеклянный', 'стеклянная'] },
] as const;

const COLOR_OPTIONS = [
  { slug: 'sinij', value: 'Синий', synonyms: ['синяя', 'синий'] },
  { slug: 'belyj', value: 'Белый', synonyms: ['белая', 'белый'] },
  { slug: 'zelenyj', value: 'Зелёный', synonyms: ['зеленая', 'зеленое', 'зеленый'] },
] as const;

interface ProductFixture {
  readonly key: string;
  readonly title: string;
  readonly category: string;
  readonly document: string;
  readonly attributes: Readonly<Record<string, readonly string[]>>;
  readonly priceFromMinor: number;
}

const PRODUCTS: readonly ProductFixture[] = [
  { key: 'p1', title: 'Синяя керамическая ваза', category: 'keramika', document: 'Синяя керамическая ваза. Керамика. Материал: керамика. Цвет: синий.', attributes: { material: ['keramika'], color: ['sinij'] }, priceFromMinor: 450_000 },
  { key: 'p2', title: 'Плед из шерсти', category: 'pledy', document: 'Плед из шерсти. Пледы. Материал: шерсть.', attributes: { material: ['sherst'] }, priceFromMinor: 300_000 },
  { key: 'p3', title: 'Льняное платье', category: 'odezhda', document: 'Льняное платье. Одежда. Материал: лен.', attributes: { material: ['len'] }, priceFromMinor: 700_000 },
  { key: 'p4', title: 'Керамическая чашка', category: 'chashki', document: 'Керамическая чашка. Чашки. Материал: керамика.', attributes: { material: ['keramika'] }, priceFromMinor: 90_000 },
  { key: 'p5', title: 'Свеча восковая', category: 'svechi', document: 'Свеча восковая. Свечи. Воск.', attributes: {}, priceFromMinor: 5_000 },
  { key: 'p6', title: 'Деревянная шкатулка', category: 'ukrasheniya', document: 'Деревянная шкатулка. Украшения. Материал: дерево.', attributes: { material: ['derevo'] }, priceFromMinor: 250_000 },
  { key: 'p7', title: 'Стеклянная ваза', category: 'keramika', document: 'Стеклянная ваза. Керамика. Материал: стекло.', attributes: { material: ['steklo'] }, priceFromMinor: 180_000 },
  { key: 'p8', title: 'Белый плед', category: 'pledy', document: 'Белый плед. Пледы. Материал: шерсть. Цвет: белый.', attributes: { material: ['sherst'], color: ['belyj'] }, priceFromMinor: 350_000 },
];

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let shopId = '';
let startedAt = new Date();
const createdCategorySlugs: string[] = [];
const createdSearchCategorySlugs: string[] = [];
const productIds: string[] = [];
const ids: Record<string, string> = {};
let definitionIds: string[] = [];

describe('Этап 5.1: golden set поисковых запросов', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
    startedAt = new Date();

    for (const category of CATEGORIES) {
      const existing = await prisma.category.findUnique({ where: { slug: category.slug } });
      if (!existing) {
        await prisma.category.create({
          data: { slug: category.slug, name: category.name, path: `/${category.slug}/`, depth: 0 },
        });
        createdCategorySlugs.push(category.slug);
      }
      const existingSearch = await prisma.searchCategory.findUnique({
        where: { slug: category.slug },
      });
      if (!existingSearch) {
        await prisma.searchCategory.create({
          data: { slug: category.slug, path: `/${category.slug}/`, name: category.name },
        });
        createdSearchCategorySlugs.push(category.slug);
      }
    }

    const keramika = await prisma.category.findUniqueOrThrow({ where: { slug: 'keramika' } });
    const material = await prisma.attributeDefinition.create({
      data: {
        categoryId: keramika.id,
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        isFilterable: true,
        includeDescendants: true,
        position: 0,
        options: {
          create: MATERIAL_OPTIONS.map((option, index) => ({
            slug: option.slug,
            value: option.value,
            synonyms: [...option.synonyms],
            position: index,
          })),
        },
      },
    });
    const color = await prisma.attributeDefinition.create({
      data: {
        categoryId: keramika.id,
        code: 'color',
        name: 'Цвет',
        type: 'SELECT',
        isFilterable: true,
        includeDescendants: true,
        position: 1,
        options: {
          create: COLOR_OPTIONS.map((option, index) => ({
            slug: option.slug,
            value: option.value,
            synonyms: [...option.synonyms],
            position: index,
          })),
        },
      },
    });
    definitionIds = [material.id, color.id];

    const options = await prisma.attributeOption.findMany({
      where: { definitionId: { in: definitionIds } },
      select: { id: true, definitionId: true, slug: true },
    });
    const optionId = new Map(
      options.map((option) => [`${option.definitionId}:${option.slug}`, option.id]),
    );

    const shop = await prisma.shop.create({
      data: {
        ownerUserId: `owner-golden${suffix}`,
        slug: `golden-anna${suffix}`,
        name: 'Мастерская Анны',
        status: 'ACTIVE',
      },
    });
    shopId = shop.id;

    const categories = await prisma.category.findMany({
      where: { slug: { in: CATEGORIES.map((category) => category.slug) } },
      select: { id: true, slug: true },
    });
    const categoryId = new Map(categories.map((category) => [category.slug, category.id]));

    for (const product of PRODUCTS) {
      const productId = `golden-${product.key}${suffix}`;
      productIds.push(productId);
      ids[product.key] = productId;

      await prisma.product.create({
        data: {
          id: productId,
          shopId,
          categoryId: categoryId.get(product.category) ?? keramika.id,
          slug: `${product.key}${suffix}`,
          title: product.title,
          description: product.document,
          materials: [],
          tags: [],
          imageUrls: [],
          status: 'PUBLISHED',
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
          priceFromMinor: product.priceFromMinor,
        },
      });

      for (const [code, slugs] of Object.entries(product.attributes)) {
        const definitionId = code === 'material' ? material.id : color.id;
        for (const slug of slugs) {
          const option = optionId.get(`${definitionId}:${slug}`);
          if (option) {
            await prisma.productAttribute.create({
              data: { productId, definitionId, optionId: option },
            });
          }
        }
      }

      await prisma.productSearchDoc.create({
        data: {
          productId,
          shopId,
          categoryPath: `/${product.category}/`,
          title: product.title,
          slug: `${product.key}${suffix}`,
          document: product.document,
          attributes: product.attributes as unknown as Prisma.InputJsonValue,
          priceFromMinor: product.priceFromMinor,
          inStock: true,
          isPublished: true,
          isHidden: false,
          sourceHash: `golden-${product.key}`,
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      });
    }
  });

  afterAll(async () => {
    await prisma.searchQuery.deleteMany({ where: { createdAt: { gte: startedAt } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productAttribute.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.attributeDefinition.deleteMany({ where: { id: { in: definitionIds } } });
    await prisma.searchCategory.deleteMany({ where: { slug: { in: createdSearchCategorySlugs } } });
    await prisma.category.deleteMany({ where: { slug: { in: createdCategorySlugs } } });
    await app.close();
  });

  it('golden set содержит не меньше 50 запросов', () => {
    expect(GOLDEN_SET.length).toBeGreaterThanOrEqual(50);
  });

  it('разбор каждого запроса: нормализация, намерение и чипы', async () => {
    for (const entry of GOLDEN_SET) {
      const response = await request(server)
        .get(`/api/search/meta?q=${encodeURIComponent(entry.q)}`)
        .expect(200);
      const meta = response.body as {
        normalized: string;
        intent: string;
        chips: { code: string; values: { slug: string }[] }[];
      };
      expect(meta.normalized, entry.q).toBe(entry.normalized);
      expect(meta.intent, entry.q).toBe(entry.intent);
      expect(
        meta.chips.map((chip) => ({
          code: chip.code,
          values: chip.values.map((value) => value.slug),
        })),
        entry.q,
      ).toEqual(entry.chips);
    }
  });

  it('«ceramika» находит керамику, а не пустую выдачу', async () => {
    const response = await request(server)
      .get(`/api/search?q=${encodeURIComponent('ceramika')}`)
      .expect(200);

    expect(response.body.degraded).toBe(true);
    expect(response.body.items.map((item: { id: string }) => item.id)).toContain(ids.p1);
  });

  it('выдача учитывает чипы: категория, материал и цвет', async () => {
    const vase = await request(server)
      .get(`/api/search?q=${encodeURIComponent('синяя керамическая ваза')}`)
      .expect(200);
    expect(vase.body.items.map((item: { id: string }) => item.id)).toEqual([ids.p1]);

    const sherst = await request(server)
      .get(`/api/search?q=${encodeURIComponent('шерсть')}`)
      .expect(200);
    expect(new Set(sherst.body.items.map((item: { id: string }) => item.id))).toEqual(
      new Set([ids.p2, ids.p8]),
    );

    const len = await request(server)
      .get(`/api/search?q=${encodeURIComponent('лен')}`)
      .expect(200);
    expect(len.body.items.map((item: { id: string }) => item.id)).toEqual([ids.p3]);
  });

  it('skip снимает чип: «керамика» без категории находит и чашку', async () => {
    const withCategory = await request(server)
      .get(`/api/search?q=${encodeURIComponent('керамика')}`)
      .expect(200);
    expect(withCategory.body.items.map((item: { id: string }) => item.id)).toEqual([ids.p1]);

    const withoutCategory = await request(server)
      .get(`/api/search?q=${encodeURIComponent('керамика')}&skip=category`)
      .expect(200);
    expect(new Set(withoutCategory.body.items.map((item: { id: string }) => item.id))).toEqual(
      new Set([ids.p1, ids.p4]),
    );
  });

  it('явный attr[...] перекрывает чип, неизвестный код — 422', async () => {
    const response = await request(server)
      .get(`/api/search?q=${encodeURIComponent('плед')}&attr[color]=belyj`)
      .expect(200);
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([ids.p8]);

    const invalid = await request(server)
      .get(`/api/search?q=${encodeURIComponent('плед')}&attr[nope]=x`)
      .expect(422);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
  });

  it('подсказки: категории и материалы по началу слова', async () => {
    const response = await request(server)
      .get(`/api/search/suggest?q=${encodeURIComponent('керам')}`)
      .expect(200);

    expect(response.body.categories).toEqual([{ slug: 'keramika', name: 'Керамика' }]);
    expect(response.body.materials).toEqual([
      { code: 'material', slug: 'keramika', value: 'Керамика' },
    ]);
  });
});
