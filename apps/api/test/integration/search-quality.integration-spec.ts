import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { SearchQualityService, SearchRepository } from '../../src/modules/search/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;

let app: INestApplication;
let prisma: PrismaService;
let repository: SearchRepository;
let quality: SearchQualityService;
let startedAt = new Date();
const shopIds: string[] = [];

describe('Этап 5.3: расчёт метрик качества поиска', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    repository = app.get(SearchRepository);
    quality = app.get(SearchQualityService);
    startedAt = new Date();

    const oldShop = await prisma.shop.create({
      data: {
        ownerUserId: `owner-quality-old${suffix}`,
        slug: `quality-old${suffix}`,
        name: 'Старый бренд',
        status: 'ACTIVE',
        approvedAt: new Date(Date.now() - 200 * 24 * 60 * 60 * 1000),
      },
    });
    const newShop = await prisma.shop.create({
      data: {
        ownerUserId: `owner-quality-new${suffix}`,
        slug: `quality-new${suffix}`,
        name: 'Новый бренд',
        status: 'ACTIVE',
        approvedAt: new Date(),
      },
    });
    shopIds.push(oldShop.id, newShop.id);

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await prisma.searchQuery.createMany({
      data: [
        { raw: 'плед', normalized: 'плед', resultCount: 0, shownShopIds: [], expiresAt },
        { raw: 'ваза', normalized: 'ваза', resultCount: 0, shownShopIds: [], expiresAt },
        {
          raw: 'керамика',
          normalized: 'керамика',
          resultCount: 2,
          shownShopIds: [oldShop.id, newShop.id],
          expiresAt,
        },
        {
          raw: 'керамика',
          normalized: 'керамика',
          resultCount: 1,
          shownShopIds: [oldShop.id],
          expiresAt,
        },
      ],
    });
    await prisma.searchFeedback.createMany({
      data: [
        { query: 'керамика', verdict: 'USEFUL' },
        { query: 'керамика', verdict: 'USEFUL' },
        { query: 'плед', verdict: 'NOT_RELEVANT', reason: 'не тот цвет' },
      ],
    });
  });

  afterAll(async () => {
    await prisma.searchFeedback.deleteMany({ where: { createdAt: { gte: startedAt } } });
    await prisma.searchQuery.deleteMany({ where: { createdAt: { gte: startedAt } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await app?.close();
  });

  it('сырые счётчики периода: zero-result, оценки, топ-запросы, показы брендов', async () => {
    const raw = await repository.findSearchQualityMetrics(
      new Date(startedAt.getTime() - 1000),
      new Date(Date.now() + 1000),
    );

    expect(raw.queries).toBe(4);
    expect(raw.zeroResultQueries).toBe(2);
    expect(raw.feedbackUseful).toBe(2);
    expect(raw.feedbackNotRelevant).toBe(1);
    expect(raw.topReasons).toEqual([{ reason: 'не тот цвет', count: 1 }]);
    expect(raw.topQueries[0]).toEqual({ query: 'керамика', count: 2, zeroResult: 0 });
    expect(raw.impressionsByShop).toEqual(
      expect.arrayContaining([
        { shopId: shopIds[0], impressions: 2 },
        { shopId: shopIds[1], impressions: 1 },
      ]),
    );
  });

  it('консоль качества считает доли и долю новых брендов', async () => {
    const view = await quality.getQuality(30);

    expect(view.metrics.queries).toBeGreaterThanOrEqual(4);
    expect(view.metrics.zeroResultQueries).toBeGreaterThanOrEqual(2);
    expect(view.metrics.zeroResultRate).toBeGreaterThan(0);
    expect(view.metrics.feedbackTotal).toBeGreaterThanOrEqual(3);
    expect(view.metrics.notRelevantRate).toBeGreaterThan(0);
    expect(view.metrics.newBrandShare).toBeGreaterThan(0);
    expect(view.metrics.concentration).toBeGreaterThan(0);
    expect(view.metrics.brands.some((brand) => brand.shopId === shopIds[1] && brand.isNewBrand)).toBe(
      true,
    );
  });

  it('срез качества сохраняется и читается последним', async () => {
    const snapshot = await quality.createSnapshot(30);

    expect(snapshot.queries).toBeGreaterThanOrEqual(4);
    expect(snapshot.periodEnd.getTime()).toBeGreaterThan(snapshot.periodStart.getTime());

    const latest = await repository.findLatestQualitySnapshot();
    expect(latest?.id).toBe(snapshot.id);
    expect(latest?.brands.length).toBeGreaterThan(0);
  });
});
