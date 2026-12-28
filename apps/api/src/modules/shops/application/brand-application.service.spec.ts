import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type {
  EnqueueNotificationInput,
  NotificationQueue,
} from '../../../shared/kernel/notifications/notification-queue.port.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import type { MediaService } from '../../media/index.js';
import {
  BrandApplicationService,
  APPLICATION_SUBMITTED_EVENT,
} from './brand-application.service.js';
import type { ShopsService } from './shops.service.js';
import type {
  AddApplicationMessageData,
  ApplicationDecisionData,
  ApplicationMessage,
  ApplicationQueueFilter,
  AssignApplicationData,
  BrandApplication,
  CreateApplicationData,
  SubmitApplicationData,
} from '../domain/application.entity.js';
import { ApplicationRepository } from '../domain/application.repository.js';
import { isActiveStage } from '../domain/application-stage.js';
import type {
  Shop,
  ShopModerationEvent,
  ShopModerationTransitionInput,
  ShopWithApplication,
} from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUserId: 'u1',
    slug: 'anna-shop',
    name: 'Мастерская Анны',
    description: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
    city: null,
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    status: 'DRAFT',
    isHidden: false,
    approvedAt: null,
    vacationFrom: null,
    vacationTo: null,
    vacationMode: null,
    vacationMessage: null,
    closeRequestedAt: null,
    closedAt: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeApplication(overrides: Partial<BrandApplication> = {}): BrandApplication {
  return {
    id: 'app-1',
    shopId: 'shop-1',
    stage: 'DRAFT',
    draftPayload: null,
    submittedPayload: null,
    brandName: null,
    contactEmail: null,
    categoryIds: [],
    priceFromMinor: null,
    priceToMinor: null,
    publicTokenHash: null,
    submittedAt: null,
    decisionAt: null,
    reapplyAfter: null,
    waitlistReason: null,
    reviewMessage: null,
    curatorUserId: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/** Полный payload мастера: 5 работ портфолио — минимум по PRODUCT_MAP §4.1. */
function fullPayload(): Record<string, unknown> {
  return {
    contact: { name: 'Анна Мастерова', role: 'Основатель', email: 'anna@example.com', phone: '+7 900 000-00-00' },
    brand: {
      name: 'Мастерская Анны',
      year: 2019,
      country: 'Россия',
      socialLinks: [],
      description: 'Керамика ручной работы небольшими партиями.',
      aesthetics: 'Тихая пластика, натуральные глазури',
    },
    legal: { entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' },
    categories: { primary: ['cat-1'], additional: [], priceFromMinor: 100_000, priceToMinor: 900_000 },
    portfolio: {
      works: Array.from({ length: 5 }, (_, index) => ({
        title: `Работа ${index + 1}`,
        materials: 'Глина, глазурь',
        technique: 'Ручная лепка',
        maker: 'Анна',
        mediaIds: [`media-${index + 1}`],
      })),
    },
    authorship: {
      statement: 'Все работы выполнены мной, права на фото принадлежат мне.',
      imageRightsConfirmed: true,
    },
    production: { where: 'Своя мастерская в Твери', kind: 'HANDMADE', capacityPerMonth: 40 },
    logistics: { shipFromCity: 'Тверь', deliveryZones: ['РФ'], carriers: ['СДЭК'], handlingDays: 3 },
    policies: { returnsStandard: true, sla: true },
    consents: { marketplaceRules: true, personalData: true },
  };
}

class InMemoryApplicationRepository extends ApplicationRepository {
  readonly items = new Map<string, BrandApplication>();
  readonly messages: ApplicationMessage[] = [];
  private seq = 0;

  override async findActive(shopId: string): Promise<BrandApplication | null> {
    return this.latest(shopId, (item) => isActiveStage(item.stage));
  }

  override async findLatest(shopId: string): Promise<BrandApplication | null> {
    return this.latest(shopId, () => true);
  }

  override async findApproved(shopId: string): Promise<BrandApplication | null> {
    return this.latest(shopId, (item) => item.stage === 'APPROVED');
  }

  override async findById(id: string): Promise<BrandApplication | null> {
    return this.items.get(id) ?? null;
  }

  override async findByTokenHash(tokenHash: string): Promise<BrandApplication | null> {
    return [...this.items.values()].find((item) => item.publicTokenHash === tokenHash) ?? null;
  }

  override async create(data: CreateApplicationData): Promise<BrandApplication> {
    this.seq += 1;
    const application = makeApplication({
      id: `app-${this.seq}`,
      shopId: data.shopId,
      draftPayload: data.draftPayload,
      createdAt: new Date(NOW.getTime() + this.seq * 1000),
    });
    this.items.set(application.id, application);
    return application;
  }

  override async saveDraft(
    applicationId: string,
    payload: Record<string, unknown>,
  ): Promise<BrandApplication> {
    return this.patch(applicationId, { draftPayload: payload });
  }

  override async submit(data: SubmitApplicationData): Promise<BrandApplication> {
    return this.patch(data.applicationId, {
      stage: data.stage,
      submittedPayload: data.submittedPayload,
      brandName: data.brandName,
      contactEmail: data.contactEmail,
      categoryIds: data.categoryIds,
      priceFromMinor: data.priceFromMinor,
      priceToMinor: data.priceToMinor,
      publicTokenHash: data.publicTokenHash,
      submittedAt: data.submittedAt,
      decisionAt: null,
      reapplyAfter: null,
      waitlistReason: null,
      reviewMessage: null,
    });
  }

  override async applyDecision(data: ApplicationDecisionData): Promise<BrandApplication> {
    return this.patch(data.applicationId, {
      stage: data.stage,
      decisionAt: data.decisionAt,
      reapplyAfter: data.reapplyAfter,
      waitlistReason: data.waitlistReason,
      reviewMessage: data.reviewMessage,
    });
  }

  override async withdraw(applicationId: string): Promise<BrandApplication> {
    return this.patch(applicationId, { stage: 'WITHDRAWN' });
  }

  override async listQueue(filter: ApplicationQueueFilter): Promise<BrandApplication[]> {
    return [...this.items.values()].filter(
      (item) =>
        filter.stages.includes(item.stage) &&
        (filter.curatorUserId === undefined || item.curatorUserId === filter.curatorUserId),
    );
  }

  override async assign(data: AssignApplicationData): Promise<BrandApplication> {
    return this.patch(data.applicationId, {
      curatorUserId: data.curatorUserId,
      ...(data.stage ? { stage: data.stage } : {}),
    });
  }

  override async hasRejected(shopId: string): Promise<boolean> {
    return [...this.items.values()].some(
      (item) => item.shopId === shopId && item.stage === 'REJECTED',
    );
  }

  override async listMessages(applicationId: string): Promise<ApplicationMessage[]> {
    return this.messages.filter((message) => message.applicationId === applicationId);
  }

  override async addMessage(data: AddApplicationMessageData): Promise<ApplicationMessage> {
    const message: ApplicationMessage = {
      id: `msg-${this.messages.length + 1}`,
      applicationId: data.applicationId,
      authorRole: data.authorRole,
      authorUserId: data.authorUserId,
      body: data.body,
      createdAt: new Date(NOW.getTime() + this.messages.length * 1000),
    };
    this.messages.push(message);
    return message;
  }

  private latest(
    shopId: string,
    predicate: (item: BrandApplication) => boolean,
  ): BrandApplication | null {
    const rows = [...this.items.values()]
      .filter((item) => item.shopId === shopId && predicate(item))
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
    return rows[0] ?? null;
  }

  private patch(applicationId: string, changes: Partial<BrandApplication>): BrandApplication {
    const current = this.items.get(applicationId);
    if (!current) {
      throw new Error(`Заявка ${applicationId} не найдена`);
    }
    const updated = { ...current, ...changes };
    this.items.set(applicationId, updated);
    return updated;
  }
}

class StubShopRepository extends ShopRepository {
  readonly transitions: ShopModerationTransitionInput[] = [];

  override async findBySlug(): Promise<Shop | null> {
    return null;
  }

  override async findByOwnerId(): Promise<Shop | null> {
    return null;
  }

  override async findByIds(): Promise<Shop[]> {
    return [];
  }

  override async findActiveIds(): Promise<string[]> {
    return [];
  }

  override async findAllIds(): Promise<string[]> {
    return [];
  }

  override async findPublic(): Promise<Shop[]> {
    return [];
  }

  override async findPublicApprovedSince(): Promise<Shop[]> {
    return [];
  }

  override async create(): Promise<Shop> {
    throw new Error('create не используется в тестах заявки');
  }

  override async update(): Promise<Shop | null> {
    return null;
  }

  override async listByStatus(): Promise<ShopWithApplication[]> {
    return [];
  }

  override async transition(input: ShopModerationTransitionInput): Promise<void> {
    this.transitions.push(input);
  }

  override async listModerationEvents(): Promise<ShopModerationEvent[]> {
    return [];
  }

  // Жизненный цикл (этап 3.6) в тестах заявки не участвует.

  override async applyLifecycle(): Promise<Shop> {
    throw new Error('applyLifecycle не используется в тестах заявки');
  }

  override async finishVacation(): Promise<Shop | null> {
    throw new Error('finishVacation не используется в тестах заявки');
  }
}

function makeService(options: { shop?: Shop; applications?: InMemoryApplicationRepository } = {}) {
  const applications = options.applications ?? new InMemoryApplicationRepository();
  const shops = new StubShopRepository();
  const shop = options.shop ?? makeShop();
  const enqueue = vi.fn(async (_input: EnqueueNotificationInput, _tx?: DbTransaction) => ({
    queued: true,
  }));
  const syncApplicationMedia = vi.fn(async () => undefined);
  const service = new BrandApplicationService(
    applications,
    shops,
    { getMyShop: vi.fn(async () => shop) } as unknown as ShopsService,
    { syncApplicationMedia } as unknown as MediaService,
    { enqueue } as unknown as NotificationQueue,
    {
      run: async (callback: (tx: DbTransaction) => Promise<unknown>) => callback({} as DbTransaction),
    } as unknown as UnitOfWork,
  );
  return { service, applications, shops, enqueue, syncApplicationMedia, shop };
}

describe('BrandApplicationService', () => {
  it('автосохранение создаёт черновик и обновляет его же', async () => {
    const { service, applications } = makeService();

    const first = await service.saveDraft('u1', { contact: { name: 'Анна' } });
    expect(first.stage).toBe('DRAFT');
    expect(first.draftPayload).toEqual({ contact: { name: 'Анна' } });

    const second = await service.saveDraft('u1', { brand: { name: 'Мастерская Анны' } });
    expect(second.id).toBe(first.id);
    expect(applications.items.size).toBe(1);
    expect(second.draftPayload).toEqual({ brand: { name: 'Мастерская Анны' } });
  });

  it('черновик нельзя сохранить, пока заявка на рассмотрении', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set('app-1', makeApplication({ stage: 'SUBMITTED' }));
    const { service } = makeService({ applications });

    await expect(service.saveDraft('u1', {})).rejects.toMatchObject({
      code: 'APPLICATION_ALREADY_SUBMITTED',
      httpStatus: 409,
    });
  });

  it('неполная заявка — 422 APPLICATION_INCOMPLETE со списком полей', async () => {
    const { service } = makeService();

    const error = await service
      .submit('u1', { contact: { name: 'Анна' } })
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({ code: 'APPLICATION_INCOMPLETE', httpStatus: 422 });
    const missing = (error as { meta?: { missing?: string[] } }).meta?.missing ?? [];
    expect(missing).toContain('contact.role');
    expect(missing).toContain('brand');
    expect(missing).toContain('portfolio');
  });

  it('подача: стадия SUBMITTED, бренд на проверке, письмо со ссылкой и хеш токена', async () => {
    const { service, applications, shops, enqueue, syncApplicationMedia } = makeService();

    const result = await service.submit('u1', fullPayload());

    expect(result.status).toBe('PENDING_REVIEW');
    expect(result.application.stage).toBe('SUBMITTED');
    expect(result.application.brandName).toBe('Мастерская Анны');
    expect(result.application.contactEmail).toBe('anna@example.com');
    expect(result.application.categoryIds).toEqual(['cat-1']);
    expect(result.application.priceFromMinor).toBe(100_000);
    expect(result.application.submittedAt).toBeInstanceOf(Date);
    expect(result.application.publicTokenHash).toMatch(/^[0-9a-f]{64}$/);

    expect(shops.transitions).toEqual([
      expect.objectContaining({
        from: 'DRAFT',
        to: 'PENDING_REVIEW',
        action: 'SUBMIT',
        actorUserId: 'u1',
      }),
    ]);

    expect(enqueue).toHaveBeenCalledTimes(1);
    const input = enqueue.mock.calls[0]?.[0];
    expect(input?.eventType).toBe(APPLICATION_SUBMITTED_EVENT);
    expect(input?.recipientEmail).toBe('anna@example.com');
    expect(input?.data.brandName).toBe('Мастерская Анны');
    expect(input?.data.link).toMatch(/^\/for-brands\/application\/[\w-]{20,}$/);

    expect(syncApplicationMedia).toHaveBeenCalledWith('u1', result.application.id, [
      'media-1',
      'media-2',
      'media-3',
      'media-4',
      'media-5',
    ]);
    expect(applications.items.size).toBe(1);
  });

  it('повторная подача после уточнений уходит в IN_REVIEW', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set(
      'app-1',
      makeApplication({ stage: 'CHANGES_REQUESTED', draftPayload: fullPayload() }),
    );
    const { service, shops } = makeService({
      applications,
      shop: makeShop({ status: 'CHANGES_REQUESTED' }),
    });

    const result = await service.submit('u1');

    expect(result.application.stage).toBe('IN_REVIEW');
    expect(result.status).toBe('PENDING_REVIEW');
    expect(shops.transitions[0]).toMatchObject({
      from: 'CHANGES_REQUESTED',
      to: 'PENDING_REVIEW',
    });
  });

  it('повторная подача после отказа — только по истечении срока', async () => {
    const applications = new InMemoryApplicationRepository();
    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    applications.items.set('app-1', makeApplication({ stage: 'REJECTED', reapplyAfter: future }));
    const { service } = makeService({ applications, shop: makeShop({ status: 'REJECTED' }) });

    await expect(service.saveDraft('u1', {})).rejects.toMatchObject({
      code: 'REAPPLY_TOO_EARLY',
      httpStatus: 409,
    });
    await expect(service.submit('u1', fullPayload())).rejects.toMatchObject({
      code: 'REAPPLY_TOO_EARLY',
    });
  });

  it('после срока отказа создаётся новая заявка, история сохраняется', async () => {
    const applications = new InMemoryApplicationRepository();
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    applications.items.set('app-old', makeApplication({ stage: 'REJECTED', reapplyAfter: past }));
    const { service } = makeService({ applications, shop: makeShop({ status: 'REJECTED' }) });

    const result = await service.submit('u1', fullPayload());

    expect(result.application.id).not.toBe('app-old');
    expect(result.application.stage).toBe('SUBMITTED');
    expect(applications.items.size).toBe(2);
    expect(applications.items.get('app-old')?.stage).toBe('REJECTED');
  });

  it('отзыв заявки возвращает бренд в черновик и пишет системное сообщение', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set('app-1', makeApplication({ stage: 'SUBMITTED' }));
    const { service, shops } = makeService({
      applications,
      shop: makeShop({ status: 'PENDING_REVIEW' }),
    });

    const result = await service.withdraw('u1');

    expect(result.stage).toBe('WITHDRAWN');
    expect(shops.transitions[0]).toMatchObject({
      from: 'PENDING_REVIEW',
      to: 'DRAFT',
      action: 'WITHDRAW',
    });
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]).toMatchObject({ authorRole: 'SYSTEM' });
  });

  it('сообщение заявителя доступно только в переписке по поданной заявке', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set('app-1', makeApplication({ stage: 'DRAFT' }));
    const { service } = makeService({ applications });

    await expect(service.postMessage('u1', 'Вопрос')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });

    applications.items.set('app-1', makeApplication({ stage: 'SUBMITTED' }));
    const message = await service.postMessage('u1', 'Вопрос');

    expect(message).toMatchObject({ authorRole: 'APPLICANT', authorUserId: 'u1', body: 'Вопрос' });
  });

  it('публичный статус: неизвестный токен — 404, известный — стадия и переписка', async () => {
    const applications = new InMemoryApplicationRepository();
    const { service } = makeService({ applications });

    await expect(service.getPublicByToken('unknown')).rejects.toMatchObject({
      code: 'APPLICATION_TOKEN_INVALID',
      httpStatus: 404,
    });

    const token = 'known-token';
    applications.items.set(
      'app-1',
      makeApplication({
        stage: 'SUBMITTED',
        brandName: 'Мастерская Анны',
        publicTokenHash: createHash('sha256').update(token).digest('hex'),
      }),
    );
    applications.messages.push({
      id: 'msg-1',
      applicationId: 'app-1',
      authorRole: 'CURATOR',
      authorUserId: 'admin-1',
      body: 'Уточните, пожалуйста, производство',
      createdAt: NOW,
    });

    const view = await service.getPublicByToken(token);

    expect(view.stage).toBe('SUBMITTED');
    expect(view.brandName).toBe('Мастерская Анны');
    expect(view.messages).toHaveLength(1);
    expect(view.messages[0]?.body).toBe('Уточните, пожалуйста, производство');
  });

  it('решение REJECT ставит срок повторной подачи и сообщение куратора', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set('app-1', makeApplication({ stage: 'SUBMITTED' }));
    const { service } = makeService({ applications });

    await service.applyDecision(
      makeShop({ status: 'PENDING_REVIEW' }),
      { action: 'REJECT', publicMessage: 'Не подходит ассортимент', actorUserId: 'admin-1' },
      {} as DbTransaction,
    );

    const updated = applications.items.get('app-1');
    expect(updated?.stage).toBe('REJECTED');
    expect(updated?.reviewMessage).toBe('Не подходит ассортимент');
    expect(updated?.decisionAt).toBeInstanceOf(Date);
    const days =
      ((updated?.reapplyAfter?.getTime() ?? 0) - (updated?.decisionAt?.getTime() ?? 0)) / 86_400_000;
    expect(Math.round(days)).toBe(90);
    expect(applications.messages[0]).toMatchObject({
      authorRole: 'CURATOR',
      authorUserId: 'admin-1',
      body: 'Не подходит ассортимент',
    });
  });

  it('решение APPROVE очищает текст прошлого решения и срок', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set(
      'app-1',
      makeApplication({
        stage: 'IN_REVIEW',
        reviewMessage: 'старое сообщение',
        reapplyAfter: new Date('2026-06-01T00:00:00.000Z'),
      }),
    );
    const { service } = makeService({ applications });

    await service.applyDecision(
      makeShop({ status: 'PENDING_REVIEW' }),
      { action: 'APPROVE', publicMessage: null, actorUserId: 'admin-1' },
      {} as DbTransaction,
    );

    const updated = applications.items.get('app-1');
    expect(updated?.stage).toBe('APPROVED');
    expect(updated?.reviewMessage).toBeNull();
    expect(updated?.reapplyAfter).toBeNull();
    expect(applications.messages).toHaveLength(0);
  });

  it('WAITLIST сохраняет причину листа ожидания', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set('app-1', makeApplication({ stage: 'SUBMITTED' }));
    const { service } = makeService({ applications });

    await service.applyDecision(
      makeShop({ status: 'PENDING_REVIEW' }),
      { action: 'WAITLIST', publicMessage: 'Откроем категорию позже', actorUserId: 'admin-1' },
      {} as DbTransaction,
    );

    const updated = applications.items.get('app-1');
    expect(updated?.stage).toBe('WAITLISTED');
    expect(updated?.waitlistReason).toBe('Откроем категорию позже');
  });

  it('решение без активной заявки — 404 APPLICATION_NOT_FOUND', async () => {
    const { service } = makeService();

    await expect(
      service.applyDecision(
        makeShop(),
        { action: 'APPROVE', publicMessage: null, actorUserId: 'admin-1' },
        {} as DbTransaction,
      ),
    ).rejects.toMatchObject({ code: 'APPLICATION_NOT_FOUND', httpStatus: 404 });
  });

  it('getMyApplication возвращает статус бренда и заявку с перепиской', async () => {
    const applications = new InMemoryApplicationRepository();
    applications.items.set('app-1', makeApplication({ stage: 'SUBMITTED' }));
    applications.messages.push({
      id: 'msg-1',
      applicationId: 'app-1',
      authorRole: 'APPLICANT',
      authorUserId: 'u1',
      body: 'Готовы ответить на вопросы',
      createdAt: NOW,
    });
    const { service } = makeService({
      applications,
      shop: makeShop({ status: 'PENDING_REVIEW' }),
    });

    const view = await service.getMyApplication('u1');

    expect(view.status).toBe('PENDING_REVIEW');
    expect(view.application?.stage).toBe('SUBMITTED');
    expect(view.application?.messages).toHaveLength(1);
  });
});


