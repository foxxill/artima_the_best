import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { ObjectStorage } from '../../src/shared/kernel/storage/object-storage.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';
import { InMemoryObjectStorage } from '../support/in-memory-object-storage.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const shopSlug = `e2e-space-ed${suffix}`;
const shopName = `Бренд редактора ${suffix}`;

type Agent = ReturnType<typeof request.agent>;

interface CompletedMedia {
  readonly id: string;
  readonly urls: { readonly full: string; readonly card: string; readonly thumb: string };
}

let app: INestApplication;
let prisma: PrismaService;
let storage: InMemoryObjectStorage;
let server: Server;
let seller: Agent;
let buyer: Agent;
let admin: Agent;
let shopId = '';
let adminId = '';
const accountIds: string[] = [];

async function png(): Promise<Buffer> {
  return sharp({
    create: { width: 320, height: 240, channels: 3, background: { r: 90, g: 140, b: 120 } },
  })
    .png()
    .toBuffer();
}

async function uploadImage(agent: Agent): Promise<CompletedMedia> {
  const bytes = await png();
  const intent = await agent
    .post('/api/media/uploads')
    .send({ contentType: 'image/png', sizeBytes: bytes.length })
    .expect(201);

  storage.objects.set(InMemoryObjectStorage.keyFromUploadUrl(intent.body.uploadUrl), {
    body: bytes,
    contentType: 'image/png',
  });

  const completed = await agent.post(`/api/media/${intent.body.mediaId}/complete`).expect(201);
  return completed.body as CompletedMedia;
}

const storyBlock = {
  type: 'STORY',
  title: 'Как всё началось',
  body: 'Мастерская выросла из домашней печи и любви к глине.',
  mediaIds: [],
  content: null,
};

describe('Этап 4.4: Brand Space и редактор блоков', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ObjectStorage)
      .useClass(InMemoryObjectStorage)
      .compile();

    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    storage = app.get(ObjectStorage) as InMemoryObjectStorage;
    server = app.getHttpServer() as Server;

    seller = request.agent(server);
    buyer = request.agent(server);
    admin = request.agent(server);

    const sellerSession = await registerUser(seller, `e2e-space-ed-seller${suffix}@example.com`);
    const buyerSession = await registerUser(buyer, `e2e-space-ed-buyer${suffix}@example.com`);
    adminId = (await registerUser(admin, `e2e-space-ed-admin${suffix}@example.com`)).userId;
    accountIds.push(sellerSession.userId, buyerSession.userId, adminId);

    await prisma.accountRole.create({ data: { accountId: adminId, role: 'ADMIN' } });

    const created = await seller
      .post('/api/shops')
      .send({ name: shopName, slug: shopSlug, city: 'Тверь' })
      .expect(201);
    shopId = created.body.shop.id as string;
    await approveShop(app, shopId);

    // Одобренная заявка и пройденный KYC: витрина показывает юрлицо и значок проверки.
    await prisma.brandApplication.create({
      data: {
        shopId,
        stage: 'APPROVED',
        submittedAt: new Date(),
        decisionAt: new Date(),
        submittedPayload: {
          brand: { country: 'Россия' },
          legal: { entityType: 'ИП', registrationData: 'ИНН 123456789012', country: 'Россия' },
        },
      },
    });
    await prisma.verificationCase.create({
      data: { shopId, status: 'VERIFIED', provider: 'fake' },
    });
  });

  afterAll(async () => {
    await prisma.shopBlockRevision.deleteMany({ where: { shopId } });
    await prisma.shopBlock.deleteMany({ where: { shopId } });
    await prisma.verificationCase.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.mediaAsset.deleteMany({ where: { ownerUserId: { in: accountIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('блоки сохраняются черновиком, публикуются сразу и видны на витрине', async () => {
    const workshop = await uploadImage(seller);
    const saved = await seller
      .put('/api/studio/space')
      .send({
        blocks: [
          storyBlock,
          {
            type: 'WORKSHOP',
            title: 'Мастерская',
            body: 'Работаем в центре Твери.',
            mediaIds: [workshop.id],
            content: { alts: ['Мастерская у реки'] },
          },
        ],
      })
      .expect(200);

    expect(saved.body.blocks).toHaveLength(2);
    expect(saved.body.blocks[0]).toMatchObject({ type: 'STORY', isPublished: false });
    expect(saved.body.blocks[1].media[0]).toMatchObject({
      id: workshop.id,
      url: workshop.urls.full,
    });

    // Черновики на витрину не попадают.
    const draftSpace = await request(server).get(`/api/brands/${shopSlug}`).expect(200);
    expect(draftSpace.body.blocks).toEqual([]);

    const published = await seller.post('/api/studio/space/publish').send({}).expect(201);
    expect(
      published.body.blocks.every((block: { isPublished: boolean }) => block.isPublished),
    ).toBe(true);

    const space = await request(server).get(`/api/brands/${shopSlug}`).expect(200);
    expect(space.body).toMatchObject({ slug: shopSlug, name: shopName });
    expect(space.body.blocks.map((block: { type: string }) => block.type)).toEqual([
      'STORY',
      'WORKSHOP',
    ]);
    expect(space.body.brand).toMatchObject({ verified: true, country: 'Россия' });
    expect(space.body).not.toHaveProperty('ownerUserId');

    const about = await request(server).get(`/api/brands/${shopSlug}/about`).expect(200);
    expect(about.body.blocks.map((block: { type: string }) => block.type)).toEqual([
      'STORY',
      'WORKSHOP',
    ]);

    const terms = await request(server).get(`/api/brands/${shopSlug}/terms`).expect(200);
    expect(terms.body.terms).toMatchObject({
      shippingPriceMinor: 0,
      pickupAvailable: true,
      legal: { entityType: 'ИП', registrationData: 'ИНН 123456789012' },
    });
  });

  it('название и лого уходят на модерацию, остальное публикуется сразу', async () => {
    const logo = await uploadImage(seller);
    const newName = `Новое имя бренда ${suffix}`;

    const saved = await seller
      .put('/api/studio/space')
      .send({
        blocks: [
          storyBlock,
          { type: 'LOGO', title: null, body: null, mediaIds: [], content: null },
          { type: 'PROCESS', title: 'Процесс', body: 'Обжиг при 1200 градусах.', mediaIds: [] },
        ],
        name: newName,
        logoMediaId: logo.id,
      })
      .expect(200);

    const pending = saved.body.revisions.filter(
      (revision: { status: string }) => revision.status === 'PENDING',
    );
    expect(pending.map((revision: { kind: string }) => revision.kind).sort()).toEqual([
      'LOGO',
      'NAME',
    ]);

    // Публичные поля бренда до одобрения не меняются, новый блок — черновик до публикации.
    const before = await request(server).get(`/api/brands/${shopSlug}`).expect(200);
    expect(before.body.name).toBe(shopName);
    expect(before.body.logoUrl).toBeNull();
    expect(before.body.blocks.map((block: { type: string }) => block.type)).not.toContain(
      'PROCESS',
    );

    // Публикация блоков не ждёт модерации: пост-модерация, а не премодерация.
    await seller.post('/api/studio/space/publish').send({}).expect(201);
    const published = await request(server).get(`/api/brands/${shopSlug}`).expect(200);
    expect(published.body.blocks.map((block: { type: string }) => block.type)).toContain(
      'PROCESS',
    );
    expect(published.body.name).toBe(shopName);

    const revisions = await admin.get(`/api/admin/brands/${shopId}/space-revisions`).expect(200);
    const nameRevision = revisions.body.find(
      (revision: { kind: string; status: string }) =>
        revision.kind === 'NAME' && revision.status === 'PENDING',
    );
    const logoRevision = revisions.body.find(
      (revision: { kind: string; status: string }) =>
        revision.kind === 'LOGO' && revision.status === 'PENDING',
    );

    const approved = await admin
      .post(`/api/admin/brands/${shopId}/space-revisions/${nameRevision.id}/decision`)
      .send({ decision: 'APPROVE' })
      .expect(201);
    expect(approved.body.status).toBe('APPROVED');

    const afterName = await request(server).get(`/api/brands/${shopSlug}`).expect(200);
    expect(afterName.body.name).toBe(newName);

    const noReason = await admin
      .post(`/api/admin/brands/${shopId}/space-revisions/${logoRevision.id}/decision`)
      .send({ decision: 'REJECT' })
      .expect(422);
    expect(noReason.body.code).toBe('MODERATION_REASON_REQUIRED');

    const rejected = await admin
      .post(`/api/admin/brands/${shopId}/space-revisions/${logoRevision.id}/decision`)
      .send({ decision: 'REJECT', reason: 'Логотип нечитаем в малом размере' })
      .expect(201);
    expect(rejected.body.status).toBe('REJECTED');

    const afterLogo = await request(server).get(`/api/brands/${shopSlug}`).expect(200);
    expect(afterLogo.body.logoUrl).toBeNull();
  });

  it('призыв покупать вне ARTIMA — 422 EXTERNAL_PURCHASE_CALL (BRD-07)', async () => {
    const response = await seller
      .put('/api/studio/space')
      .send({
        blocks: [
          {
            type: 'LINKS',
            title: 'Где нас найти',
            body: null,
            mediaIds: [],
            content: {
              links: [{ url: 'https://brand.example.com', label: 'Купить на сайте дешевле' }],
            },
          },
        ],
      })
      .expect(422);
    expect(response.body.code).toBe('EXTERNAL_PURCHASE_CALL');
  });

  it('низкий контраст обложки — предупреждение 422, с согласием сохраняется', async () => {
    const cover = {
      type: 'COVER',
      title: 'Обложка',
      body: null,
      mediaIds: [],
      content: { textColor: '#cccccc', overlayColor: '#ffffff' },
    };

    const blocked = await seller.put('/api/studio/space').send({ blocks: [cover] }).expect(422);
    expect(blocked.body.code).toBe('CONTRAST_TOO_LOW');

    const accepted = await seller
      .put('/api/studio/space')
      .send({ blocks: [cover], acceptContrastWarning: true })
      .expect(200);
    expect(accepted.body.warnings).toEqual([
      expect.objectContaining({ code: 'CONTRAST_TOO_LOW', blockType: 'COVER' }),
    ]);

    const preview = await seller.get('/api/studio/space/preview').expect(200);
    expect(preview.body.blocks.map((block: { type: string }) => block.type)).toEqual(['COVER']);
    expect(preview.body.warnings).toEqual([expect.objectContaining({ code: 'CONTRAST_TOO_LOW' })]);
  });

  it('приостановленный бренд отвечает 410 SHOP_SUSPENDED на всех публичных страницах', async () => {
    await prisma.shop.update({ where: { id: shopId }, data: { status: 'SUSPENDED' } });
    try {
      for (const path of [
        `/api/brands/${shopSlug}`,
        `/api/brands/${shopSlug}/about`,
        `/api/brands/${shopSlug}/terms`,
      ]) {
        const response = await request(server).get(path).expect(410);
        expect(response.body.code).toBe('SHOP_SUSPENDED');
      }
    } finally {
      await prisma.shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
    }
  });

  it('редактор Brand Space закрыт для покупателя', async () => {
    const response = await buyer.get('/api/studio/space').expect(403);
    expect(response.body.code).toBe('ROLE_REQUIRED');
  });
});
