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
const suffix = `-${runId}`;
const rootSlug = `e2e-cat-root${suffix}`;
const childSlug = `e2e-cat-child${suffix}`;
const productSlug = `e2e-cat-item${suffix}`;
const adminEmail = `e2e-cat-admin${suffix}@example.com`;
const moderatorEmail = `e2e-cat-mod${suffix}@example.com`;
const buyerEmail = `e2e-cat-buyer${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let admin: Agent;
let moderator: Agent;
let buyer: Agent;
let rootId = '';
let childId = '';
let productId = '';
let createdId = '';
let secondRootId = '';
const accountIds: string[] = [];
const categoryIds: string[] = [];
const categorySlugs: string[] = [];

interface AdminNode {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly depth: number;
  readonly productCount: number;
  readonly children: readonly AdminNode[];
}

function findNode(nodes: readonly AdminNode[], id: string): AdminNode | undefined {
  for (const node of nodes) {
    if (node.id === id) {
      return node;
    }
    const found = findNode(node.children, id);
    if (found) {
      return found;
    }
  }
  return undefined;
}

async function treeNode(id: string): Promise<AdminNode | undefined> {
  const response = await request(server).get('/api/categories').expect(200);
  return findNode(response.body as readonly AdminNode[], id);
}

describe('Этап 4 «Демо v2»: категории в админке', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    admin = request.agent(server);
    moderator = request.agent(server);
    buyer = request.agent(server);
    const adminSession = await registerUser(admin, adminEmail);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(adminSession.userId, moderatorSession.userId, buyerSession.userId);
    await prisma.accountRole.createMany({
      data: [
        { accountId: adminSession.userId, role: 'ADMIN' },
        { accountId: moderatorSession.userId, role: 'MODERATOR' },
      ],
    });

    const root = await prisma.category.create({
      data: { slug: rootSlug, name: 'E2E раздел', path: `/${rootSlug}/`, depth: 0, position: 0 },
    });
    rootId = root.id;
    const child = await prisma.category.create({
      data: {
        slug: childSlug,
        name: 'E2E пледы',
        parentId: root.id,
        path: `/${rootSlug}/${childSlug}/`,
        depth: 1,
        position: 0,
      },
    });
    childId = child.id;
    categoryIds.push(root.id, child.id);
    categorySlugs.push(rootSlug, childSlug);

    // Товар создаётся напрямую: для проверки проекции достаточно строки каталога,
    // витрина и бренды в этом сценарии не участвуют.
    const product = await prisma.product.create({
      data: {
        shopId: `e2e-cat-shop${suffix}`,
        categoryId: child.id,
        slug: productSlug,
        title: 'Товар для категорий',
        description: 'Проверка обновления проекции поиска.',
        materials: ['глина'],
        tags: ['лимит'],
        imageUrls: [],
        status: 'PUBLISHED',
        publishedAt: new Date(),
        priceFromMinor: 100_000,
        variants: {
          create: [{ title: 'Основной', priceMinor: 100_000, stockQty: 1, shopId: `e2e-cat-shop${suffix}`, isDefault: true }],
        },
      },
    });
    productId = product.id;
  });

  afterAll(async () => {
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.embeddingJob.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId } } });
    await prisma.productVariant.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.searchCategory.deleteMany({ where: { slug: { in: categorySlugs } } });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('список категорий только для ADMIN: гость 401, покупатель и модератор 403', async () => {
    await request(server).get('/api/admin/categories').expect(401);
    await buyer.get('/api/admin/categories').expect(403);
    await moderator.get('/api/admin/categories').expect(403);

    const list = await admin.get('/api/admin/categories').expect(200);
    const nodes = list.body as readonly AdminNode[];
    expect(findNode(nodes, rootId)).toMatchObject({
      name: 'E2E раздел',
      path: `/${rootSlug}/`,
      productCount: 0,
    });
    expect(findNode(nodes, childId)).toMatchObject({
      path: `/${rootSlug}/${childSlug}/`,
      depth: 1,
      productCount: 1,
    });
  });

  it('создаёт подкатегорию, строит slug из названия и проверяет занятость и валидацию', async () => {
    const created = await admin
      .post('/api/admin/categories')
      .send({ name: 'Новые пледы', parentId: rootId })
      .expect(201);
    createdId = created.body.id as string;
    categoryIds.push(createdId);
    categorySlugs.push(created.body.slug as string);
    expect(created.body).toMatchObject({
      slug: 'novye-pledy',
      name: 'Новые пледы',
      parentId: rootId,
      path: `/${rootSlug}/novye-pledy/`,
      depth: 1,
      position: 1,
      productCount: 0,
    });

    const taken = await admin
      .post('/api/admin/categories')
      .send({ name: 'Дубль', slug: rootSlug })
      .expect(409);
    expect(taken.body.code).toBe('SLUG_TAKEN');

    const invalidSlug = await admin
      .post('/api/admin/categories')
      .send({ name: 'Дубль', slug: 'ab' })
      .expect(422);
    expect(invalidSlug.body.code).toBe('VALIDATION_ERROR');

    const emptyPatch = await admin.patch(`/api/admin/categories/${childId}`).send({}).expect(422);
    expect(emptyPatch.body.code).toBe('VALIDATION_ERROR');

    const missing = await admin
      .post('/api/admin/categories')
      .send({ name: 'Сирота', parentId: '00000000-0000-7000-8000-000000000000' })
      .expect(404);
    expect(missing.body.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('переименование обновляет публичное дерево и документ поиска', async () => {
    const renamed = await admin
      .patch(`/api/admin/categories/${childId}`)
      .send({ name: 'Обновлённые пледы' })
      .expect(200);
    expect(renamed.body).toMatchObject({
      id: childId,
      name: 'Обновлённые пледы',
      path: `/${rootSlug}/${childSlug}/`,
      productCount: 1,
    });

    expect((await treeNode(childId))?.name).toBe('Обновлённые пледы');
    const doc = await prisma.productSearchDoc.findUnique({ where: { productId } });
    expect(doc).toMatchObject({
      categoryTitle: 'Обновлённые пледы',
      categoryPath: `/${rootSlug}/${childSlug}/`,
    });
  });

  it('перенос пересчитывает путь поддерева, цикл запрещён', async () => {
    const parent = await admin
      .post('/api/admin/categories')
      .send({ name: 'Второй раздел' })
      .expect(201);
    secondRootId = parent.body.id as string;
    const secondSlug = parent.body.slug as string;
    categoryIds.push(secondRootId);
    categorySlugs.push(secondSlug);

    const moved = await admin
      .patch(`/api/admin/categories/${childId}`)
      .send({ parentId: secondRootId })
      .expect(200);
    expect(moved.body).toMatchObject({
      parentId: secondRootId,
      path: `/${secondSlug}/${childSlug}/`,
      depth: 1,
    });
    expect((await treeNode(childId))?.path).toBe(`/${secondSlug}/${childSlug}/`);

    const doc = await prisma.productSearchDoc.findUnique({ where: { productId } });
    expect(doc).toMatchObject({
      categoryPath: `/${secondSlug}/${childSlug}/`,
      categoryTitle: 'Обновлённые пледы',
    });

    const cycle = await admin
      .patch(`/api/admin/categories/${secondRootId}`)
      .send({ parentId: childId })
      .expect(409);
    expect(cycle.body.code).toBe('CATEGORY_CYCLE');

    const self = await admin
      .patch(`/api/admin/categories/${secondRootId}`)
      .send({ parentId: secondRootId })
      .expect(409);
    expect(self.body.code).toBe('CATEGORY_CYCLE');
  });

  it('удаляет только пустую категорию; проекция поиска очищается', async () => {
    const withProducts = await admin.delete(`/api/admin/categories/${childId}`).expect(409);
    expect(withProducts.body.code).toBe('CATEGORY_NOT_EMPTY');
    const withChildren = await admin.delete(`/api/admin/categories/${rootId}`).expect(409);
    expect(withChildren.body.code).toBe('CATEGORY_NOT_EMPTY');

    const disposableSlug = `e2e-cat-del${suffix}`;
    const disposable = await admin
      .post('/api/admin/categories')
      .send({ name: 'Удаляемая', slug: disposableSlug })
      .expect(201);
    const disposableId = disposable.body.id as string;
    categoryIds.push(disposableId);
    categorySlugs.push(disposableSlug);
    expect(
      await prisma.searchCategory.findUnique({ where: { slug: disposableSlug } }),
    ).not.toBeNull();

    await admin.delete(`/api/admin/categories/${disposableId}`).expect(204);
    expect(await prisma.searchCategory.findUnique({ where: { slug: disposableSlug } })).toBeNull();
    const missing = await admin.delete(`/api/admin/categories/${disposableId}`).expect(404);
    expect(missing.body.code).toBe('CATEGORY_NOT_FOUND');

    await admin.delete(`/api/admin/categories/${createdId}`).expect(204);
    expect((await treeNode(createdId))).toBeUndefined();
  });

  it('витринные поля: isActive скрывает ветку в публичном дереве, тексты сохраняются', async () => {
    const created = await admin
      .post('/api/admin/categories')
      .send({
        name: 'Скрываемая витрина',
        parentId: childId,
        isActive: false,
        heroText: 'Заголовок раздела',
        seoTitle: 'SEO раздела',
        seoDescription: 'Описание раздела для поиска',
      })
      .expect(201);
    const id = created.body.id as string;
    categoryIds.push(id);
    categorySlugs.push(created.body.slug as string);
    expect(created.body).toMatchObject({
      isActive: false,
      heroText: 'Заголовок раздела',
      seoTitle: 'SEO раздела',
      seoDescription: 'Описание раздела для поиска',
    });

    const hiddenTree = (await request(server).get('/api/categories').expect(200))
      .body as readonly AdminNode[];
    expect(findNode(hiddenTree, id)).toBeUndefined();
    expect(
      await prisma.searchCategory.findUnique({ where: { slug: created.body.slug as string } }),
    ).toMatchObject({ isActive: false });

    const patched = await admin
      .patch(`/api/admin/categories/${id}`)
      .send({ isActive: true })
      .expect(200);
    expect(patched.body).toMatchObject({ isActive: true, heroText: 'Заголовок раздела' });
    expect(
      await prisma.searchCategory.findUnique({ where: { slug: created.body.slug as string } }),
    ).toMatchObject({ isActive: true });

    const visibleTree = (await request(server).get('/api/categories').expect(200))
      .body as readonly AdminNode[];
    expect(findNode(visibleTree, id)).toBeDefined();

    await admin.delete(`/api/admin/categories/${id}`).expect(204);
  });
});