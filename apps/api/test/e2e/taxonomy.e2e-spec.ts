import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const rootSlug = `e2e-tax-root-${runId}`;
const childSlug = `e2e-tax-child-${runId}`;
const adminEmail = `e2e-tax-admin-${runId}@example.com`;
const buyerEmail = `e2e-tax-buyer-${runId}@example.com`;
const productSlug = `e2e-tax-product-${runId}`;

type Agent = ReturnType<typeof request.agent>;

interface AdminOptionBody {
  readonly id: string;
  readonly slug: string;
  readonly value: string;
  readonly synonyms: readonly string[];
  readonly position: number;
  readonly isActive: boolean;
  readonly usageCount: number;
}

interface AdminAttributeBody {
  readonly id: string;
  readonly code: string;
  readonly type: string;
  readonly includeDescendants: boolean;
  readonly isActive: boolean;
  readonly usageCount: number;
  readonly options: readonly AdminOptionBody[];
}

interface TaxonomyCategoryBody {
  readonly id: string;
  readonly slug: string;
  readonly isActive: boolean;
  readonly children: readonly TaxonomyCategoryBody[];
}

interface PublicTaxonomyBody {
  readonly categories: readonly TaxonomyCategoryBody[];
  readonly definitions: readonly {
    readonly id: string;
    readonly code: string;
    readonly isRequired: boolean;
    readonly isActive?: boolean;
    readonly options: readonly { readonly slug: string; readonly productCount: number }[];
  }[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let admin: Agent;
let buyer: Agent;
let rootId = '';
let childId = '';
let materialId = '';
let materialHlopokId = '';
let hiddenCategoryId = '';
const accountIds: string[] = [];
const categoryIds: string[] = [];
const definitionIds: string[] = [];
const productIds: string[] = [];

function findCategory(
  nodes: readonly TaxonomyCategoryBody[],
  id: string,
): TaxonomyCategoryBody | undefined {
  for (const node of nodes) {
    if (node.id === id) {
      return node;
    }
    const found = findCategory(node.children, id);
    if (found) {
      return found;
    }
  }
  return undefined;
}

async function createAttribute(body: Record<string, unknown>): Promise<AdminAttributeBody> {
  const response = await admin.post('/api/admin/attributes').send(body).expect(201);
  const created = response.body as AdminAttributeBody;
  definitionIds.push(created.id);
  return created;
}

describe('Этап 1.2 программы: публичная таксономия и админ-словарь', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    admin = request.agent(server);
    buyer = request.agent(server);
    const adminSession = await registerUser(admin, adminEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(adminSession.userId, buyerSession.userId);
    await prisma.accountRole.create({ data: { accountId: adminSession.userId, role: 'ADMIN' } });

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E словарь', path: `/${rootSlug}/`, depth: 0, position: 0 },
    });
    rootId = root.id;
    const child = await prisma.category.create({
      data: {
        slug: childSlug,
        name: 'E2E подраздел',
        parentId: root.id,
        path: `/${rootSlug}/${childSlug}/`,
        depth: 1,
        position: 0,
      },
    });
    childId = child.id;
    categoryIds.push(root.id, child.id);
  });

  afterAll(async () => {
    await prisma.productAttribute.deleteMany({ where: { definitionId: { in: definitionIds } } });
    await prisma.attributeDefinition.deleteMany({ where: { id: { in: definitionIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.searchCategory.deleteMany({ where: { slug: { in: [rootSlug, childSlug] } } });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('словарь доступен только ADMIN: гость 401, покупатель 403', async () => {
    await request(server).get('/api/admin/attributes').expect(401);
    await buyer.get('/api/admin/attributes').expect(403);
    const list = await admin
      .get('/api/admin/attributes')
      .query({ categoryId: rootId })
      .expect(200);
    expect(list.body).toEqual([]);
  });

  it('создаёт MULTISELECT с опциями: slug транслитом, позиции по порядку', async () => {
    const created = await createAttribute({
      categoryId: rootId,
      code: 'material',
      name: 'Материал',
      type: 'MULTISELECT',
      isRequired: true,
      isFilterable: true,
      options: [{ value: 'Хлопок' }, { value: 'Лён' }],
    });
    materialId = created.id;
    expect(created).toMatchObject({
      code: 'material',
      type: 'MULTISELECT',
      includeDescendants: true,
      isRequired: true,
      usageCount: 0,
    });
    expect(created.options.map((option) => [option.slug, option.position])).toEqual([
      ['hlopok', 0],
      ['len', 1],
    ]);
    materialHlopokId = created.options[0]?.id ?? '';
  });

  it('второе определение и запреты формы: дубль кода, NUMBER без unit, BOOL со справочником', async () => {
    const condition = await createAttribute({
      categoryId: rootId,
      code: 'sostojanie',
      name: 'Состояние',
      type: 'SELECT',
      options: [{ value: 'Новое' }],
    });
    expect(condition.options[0]?.slug).toBe('novoe');

    const duplicate = await admin
      .post('/api/admin/attributes')
      .send({ categoryId: rootId, code: 'material', name: 'Дубль', type: 'TEXT' })
      .expect(409);
    expect(duplicate.body.code).toBe('ATTRIBUTE_CODE_TAKEN');

    const unitless = await admin
      .post('/api/admin/attributes')
      .send({ categoryId: rootId, code: 'ves', name: 'Вес', type: 'NUMBER' })
      .expect(422);
    expect(unitless.body.code).toBe('ATTRIBUTE_DEFINITION_INVALID');

    const boolWithOptions = await admin
      .post('/api/admin/attributes')
      .send({
        categoryId: rootId,
        code: 'flag',
        name: 'Флаг',
        type: 'BOOL',
        options: [{ value: 'Да' }],
      })
      .expect(422);
    expect(boolWithOptions.body.code).toBe('ATTRIBUTE_DEFINITION_INVALID');
  });

  it('значения справочника: добавление, правка, занятый slug и удаление', async () => {
    const added = await admin
      .post(`/api/admin/attributes/${materialId}/options`)
      .send({ value: 'Шерсть' })
      .expect(201);
    expect(added.body).toMatchObject({ slug: 'sherst', position: 2, usageCount: 0 });
    const addedId = added.body.id as string;

    const taken = await admin
      .post(`/api/admin/attributes/${materialId}/options`)
      .send({ value: 'Дубль', slug: 'sherst' })
      .expect(409);
    expect(taken.body.code).toBe('SLUG_TAKEN');

    const patched = await admin
      .patch(`/api/admin/attributes/${materialId}/options/${addedId}`)
      .send({ value: 'Шерсть овечья', synonyms: ['Wool', 'wool'] })
      .expect(200);
    expect(patched.body).toMatchObject({ value: 'Шерсть овечья', synonyms: ['wool'] });

    await admin.delete(`/api/admin/attributes/${materialId}/options/${addedId}`).expect(204);
    const missing = await admin
      .delete(`/api/admin/attributes/${materialId}/options/${addedId}`)
      .expect(404);
    expect(missing.body.code).toBe('ATTRIBUTE_OPTION_NOT_FOUND');
  });

  it('публичная таксономия отдаёт дерево, определения и опции', async () => {
    const response = await request(server).get('/api/taxonomy').expect(200);
    const body = response.body as PublicTaxonomyBody;

    expect(findCategory(body.categories, rootId)).toMatchObject({
      slug: rootSlug,
      isActive: true,
    });
    expect(findCategory(body.categories, childId)).toBeDefined();
    const material = body.definitions.find((item) => item.id === materialId);
    expect(material).toMatchObject({ code: 'material', isRequired: true });
    expect(material?.options.map((option) => [option.slug, option.productCount])).toEqual([
      ['hlopok', 0],
      ['len', 0],
    ]);
  });

  it('скрытые категория и определение не попадают на витрину', async () => {
    const hiddenCategory = await admin
      .post('/api/admin/categories')
      .send({ name: 'Скрытый раздел', parentId: childId, isActive: false })
      .expect(201);
    hiddenCategoryId = hiddenCategory.body.id as string;
    categoryIds.push(hiddenCategoryId);
    const hiddenDefinition = await createAttribute({
      categoryId: rootId,
      code: 'skrytoe',
      name: 'Скрытое',
      type: 'TEXT',
      isActive: false,
    });

    let body = (await request(server).get('/api/taxonomy').expect(200)).body as PublicTaxonomyBody;
    expect(findCategory(body.categories, hiddenCategoryId)).toBeUndefined();
    expect(body.definitions.some((item) => item.id === hiddenDefinition.id)).toBe(false);

    const adminList = await admin
      .get('/api/admin/attributes')
      .query({ categoryId: rootId })
      .expect(200);
    expect(
      (adminList.body as readonly AdminAttributeBody[]).some(
        (item) => item.id === hiddenDefinition.id,
      ),
    ).toBe(true);

    await admin
      .patch(`/api/admin/categories/${hiddenCategoryId}`)
      .send({ isActive: true })
      .expect(200);
    body = (await request(server).get('/api/taxonomy').expect(200)).body as PublicTaxonomyBody;
    expect(findCategory(body.categories, hiddenCategoryId)).toBeDefined();
  });

  it('счётчик опций считает опубликованные видимые товары, занятое не удаляется', async () => {
    const product = await prisma.product.create({
      data: {
        shopId: `e2e-tax-shop-${runId}`,
        categoryId: childId,
        slug: productSlug,
        title: 'Товар словаря',
        description: 'Проверка счётчиков публичной таксономии.',
        materials: ['хлопок'],
        tags: [],
        imageUrls: [],
        status: 'PUBLISHED',
        publishedAt: new Date(),
        priceFromMinor: 100_000,
      },
    });
    productIds.push(product.id);
    await prisma.productAttribute.create({
      data: { productId: product.id, definitionId: materialId, optionId: materialHlopokId },
    });

    let body = (await request(server).get('/api/taxonomy').expect(200)).body as PublicTaxonomyBody;
    let material = body.definitions.find((item) => item.id === materialId);
    expect(material?.options.map((option) => option.productCount)).toEqual([1, 0]);

    const inUse = await admin.delete(`/api/admin/attributes/${materialId}`).expect(409);
    expect(inUse.body.code).toBe('ATTRIBUTE_IN_USE');
    const optionInUse = await admin
      .delete(`/api/admin/attributes/${materialId}/options/${materialHlopokId}`)
      .expect(409);
    expect(optionInUse.body.code).toBe('ATTRIBUTE_IN_USE');

    await prisma.product.update({ where: { id: product.id }, data: { isHidden: true } });
    body = (await request(server).get('/api/taxonomy').expect(200)).body as PublicTaxonomyBody;
    material = body.definitions.find((item) => item.id === materialId);
    expect(material?.options.map((option) => option.productCount)).toEqual([0, 0]);
  });

  it('неактивное определение скрыто на витрине и возвращается после включения', async () => {
    await admin.patch(`/api/admin/attributes/${materialId}`).send({ isActive: false }).expect(200);
    let body = (await request(server).get('/api/taxonomy').expect(200)).body as PublicTaxonomyBody;
    expect(body.definitions.some((item) => item.id === materialId)).toBe(false);

    await admin.patch(`/api/admin/attributes/${materialId}`).send({ isActive: true }).expect(200);
    body = (await request(server).get('/api/taxonomy').expect(200)).body as PublicTaxonomyBody;
    expect(body.definitions.some((item) => item.id === materialId)).toBe(true);
  });

  it('свободное определение удаляется, повторное удаление — 404', async () => {
    const temporary = await createAttribute({
      categoryId: rootId,
      code: 'vremennoe',
      name: 'Временное',
      type: 'TEXT',
    });

    await admin.delete(`/api/admin/attributes/${temporary.id}`).expect(204);
    const again = await admin.delete(`/api/admin/attributes/${temporary.id}`).expect(404);
    expect(again.body.code).toBe('ATTRIBUTE_DEFINITION_NOT_FOUND');
    definitionIds.splice(definitionIds.indexOf(temporary.id), 1);
  });
});
