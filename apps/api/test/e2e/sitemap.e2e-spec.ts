import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-sm-cat${suffix}`;
const subcategorySlug = `e2e-sm-sub${suffix}`;
const shopSlug = `e2e-sm-shop${suffix}`;
const brandEmail = `e2e-sm-brand${suffix}@example.com`;
const editorEmail = `e2e-sm-editor${suffix}@example.com`;
const moderatorEmail = `e2e-sm-moderator${suffix}@example.com`;
const publishedSlug = `opublikovannyy${suffix}`;
const hiddenSlug = `skrytyy${suffix}`;
const draftSlug = `chernovik${suffix}`;
const publishedCollectionSlug = `e2e-sm-pub${suffix}`;
const draftCollectionSlug = `e2e-sm-draft${suffix}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let editor: Agent;
let moderator: Agent;
let categoryId = '';
let subcategoryId = '';
let shopId = '';
let publishedProductId = '';
let hiddenProductId = '';
let draftProductId = '';
let publishedCollectionId = '';
let draftCollectionId = '';
const accountIds: string[] = [];
const baseUrl = loadConfig().WEB_PUBLIC_URL.replace(/\/+$/, '');

describe('Этап 4.7: sitemap.xml и robots.txt из БД', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E sitemap', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;
    const subcategory = await prisma.category.create({
      data: {
        slug: subcategorySlug,
        name: 'E2E подкатегория',
        parentId: categoryId,
        path: `/${categorySlug}/${subcategorySlug}/`,
        depth: 1,
      },
    });
    subcategoryId = subcategory.id;

    brand = request.agent(server);
    editor = request.agent(server);
    moderator = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const editorSession = await registerUser(editor, editorEmail);
    const moderatorSession = await registerUser(moderator, moderatorEmail);
    accountIds.push(brandSession.userId, editorSession.userId, moderatorSession.userId);

    await prisma.accountRole.createMany({
      data: [
        { accountId: editorSession.userId, role: 'EDITOR' },
        { accountId: moderatorSession.userId, role: 'MODERATOR' },
      ],
    });

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская sitemap', slug: shopSlug, city: 'Тула', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    const createProduct = async (slug: string, title: string): Promise<string> => {
      const created = await brand
        .post('/api/seller/products')
        .send({
          categoryId,
          slug,
          title,
          description: 'Товар для проверки sitemap.',
          materials: ['глина'],
          tags: [],
          imageUrls: [`https://example.com/${slug}.webp`],
          variants: [{ title: 'Основной', priceMinor: 100_000, stockQty: 5 }],
        })
        .expect(201);
      return created.body.id as string;
    };

    publishedProductId = await createProduct(publishedSlug, 'Опубликованный товар');
    await brand.post(`/api/seller/products/${publishedProductId}/publish`).expect(201);

    hiddenProductId = await createProduct(hiddenSlug, 'Скрытый товар');
    await brand.post(`/api/seller/products/${hiddenProductId}/publish`).expect(201);
    await moderator
      .post(`/api/admin/products/${hiddenProductId}/hide`)
      .send({
        internalReason: 'фото не соответствуют товару',
        publicMessage: 'Фото не соответствуют',
      })
      .expect(201);

    draftProductId = await createProduct(draftSlug, 'Черновик товара');

    const publishedCollection = await editor
      .post('/api/admin/collections')
      .send({ slug: publishedCollectionSlug, title: 'Опубликованная подборка', description: '' })
      .expect(201);
    publishedCollectionId = publishedCollection.body.id;
    await editor.post(`/api/admin/collections/${publishedCollectionId}/publish`).expect(201);

    const draftCollection = await editor
      .post('/api/admin/collections')
      .send({ slug: draftCollectionSlug, title: 'Черновик подборки', description: '' })
      .expect(201);
    draftCollectionId = draftCollection.body.id;
  });

  afterAll(async () => {
    const productIds = [publishedProductId, hiddenProductId, draftProductId];
    await prisma.collection.deleteMany({
      where: { id: { in: [publishedCollectionId, draftCollectionId] } },
    });
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockMovement.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.stockReservation.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.productModerationEvent.deleteMany({
      where: { productId: { in: productIds } },
    });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { shopId } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: subcategoryId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('sitemap.xml: только опубликованное и доступное', async () => {
    const response = await request(server).get('/api/sitemap.xml').expect(200);
    expect(response.headers['content-type']).toContain('application/xml');
    const xml = response.text;

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain(`<loc>${baseUrl}/</loc>`);
    expect(xml).toContain(`<loc>${baseUrl}/c/${categorySlug}</loc>`);
    expect(xml).toContain(`<loc>${baseUrl}/c/${categorySlug}/${subcategorySlug}</loc>`);
    expect(xml).toContain(`<loc>${baseUrl}/b/${shopSlug}</loc>`);
    expect(xml).toContain(`<loc>${baseUrl}/selects/${publishedCollectionSlug}</loc>`);
    expect(xml).toContain(`<loc>${baseUrl}/p/${publishedSlug}-${publishedProductId}</loc>`);

    expect(xml).not.toContain(hiddenSlug);
    expect(xml).not.toContain(draftSlug);
    expect(xml).not.toContain(draftCollectionSlug);
  });

  it('приостановленный бренд и его товары выпадают из sitemap', async () => {
    await prisma.shop.update({ where: { id: shopId }, data: { status: 'SUSPENDED' } });
    try {
      const response = await request(server).get('/api/sitemap.xml').expect(200);
      expect(response.text).not.toContain(`/b/${shopSlug}`);
      expect(response.text).not.toContain(publishedSlug);
    } finally {
      await prisma.shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
    }
  });

  it('robots.txt: служебные разделы закрыты, sitemap указан', async () => {
    const response = await request(server).get('/api/robots.txt').expect(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('User-agent: *');
    expect(response.text).toContain('Disallow: /admin');
    expect(response.text).toContain('Disallow: /seller');
    expect(response.text).toContain(`Sitemap: ${baseUrl}/sitemap.xml`);
  });
});
