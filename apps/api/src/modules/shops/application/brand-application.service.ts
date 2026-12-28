import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import { MediaService } from '../../media/index.js';
import { applicationPayloadSchema } from './dto/brand-application.dto.js';
import {
  APPLICATION_DECISION_ACTIONS,
  assertCanReapply,
  computeReapplyAfter,
  DEFAULT_REAPPLY_DAYS,
  MESSAGE_ALLOWED_STAGES,
  nextApplicationStage,
  type ApplicationAction,
  type ApplicationDecisionAction,
} from '../domain/application-stage.js';
import type {
  ApplicationMessage,
  BrandApplication,
  BrandApplicationView,
  PublicApplicationView,
} from '../domain/application.entity.js';
import { ApplicationRepository } from '../domain/application.repository.js';
import { nextShopStatus } from '../domain/shop-moderation.js';
import type { Shop, ShopStatus } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { ShopsService } from './shops.service.js';

/** Код события письма о приёме заявки: совпадает с `code` шаблона (этап 3.1). */
export const APPLICATION_SUBMITTED_EVENT = 'application.submitted';

/** Код события письма о решении по заявке: совпадает с `code` шаблона (этап 3.2). */
export const APPLICATION_DECISION_EVENT = 'application.decision';

/** Решения куратора по заявке: реэкспорт из домена для существующих импортов. */
export { APPLICATION_DECISION_ACTIONS, type ApplicationDecisionAction };

export interface MyApplicationView {
  readonly status: ShopStatus;
  readonly application: BrandApplicationView | null;
}

export interface SubmitApplicationResult {
  readonly status: ShopStatus;
  readonly application: BrandApplicationView;
}

export interface ApplicationDecisionInput {
  readonly action: ApplicationDecisionAction;
  readonly publicMessage: string | null;
  readonly reapplyAfterDays?: number;
  readonly actorUserId: string;
}

/**
 * Заявка бренда v2 (этап 3.1, PRODUCT_MAP §4.1, §5.1): автосохранение мастера, подача,
 * отзыв, переписка и публичный статус по токену из письма.
 */
@Injectable()
export class BrandApplicationService {
  private readonly logger = new Logger(BrandApplicationService.name);

  constructor(
    private readonly applications: ApplicationRepository,
    private readonly shops: ShopRepository,
    private readonly shopService: ShopsService,
    private readonly media: MediaService,
    private readonly notifications: NotificationQueue,
    private readonly uow: UnitOfWork,
  ) {}

  /** Текущая заявка бренда: активная, иначе последняя (история сохраняется). */
  async getMyApplication(ownerUserId: string): Promise<MyApplicationView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    return { status: shop.status, application: await this.findCurrent(shop.id) };
  }

  /** Заявка бренда для админки: активная или последняя, с перепиской. */
  getForShop(shopId: string): Promise<BrandApplicationView | null> {
    return this.findCurrent(shopId);
  }

  /** Автосохранение черновика: `PUT /api/shops/me/application/draft`. */
  async saveDraft(
    ownerUserId: string,
    payload: Record<string, unknown>,
  ): Promise<BrandApplicationView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const active = await this.applications.findActive(shop.id);
    if (active) {
      assertEditable(active);
      return this.withMessages(await this.applications.saveDraft(active.id, payload));
    }
    return this.withMessages(await this.startNewDraft(shop, payload));
  }

  /** Подача заявки: полная проверка блоков, письмо со ссылкой и переход бренда на проверку. */
  async submit(
    ownerUserId: string,
    payload?: Record<string, unknown>,
  ): Promise<SubmitApplicationResult> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const active = await this.applications.findActive(shop.id);
    if (active && (active.stage === 'SUBMITTED' || active.stage === 'IN_REVIEW')) {
      throw DomainError.conflict(
        'APPLICATION_ALREADY_SUBMITTED',
        'Заявка уже отправлена и ждёт решения',
        { stage: active.stage },
      );
    }

    const application = active ?? (await this.startNewDraft(shop, payload ?? null));
    const candidate = payload ?? application.draftPayload ?? {};
    const parsed = applicationPayloadSchema.safeParse(candidate);
    if (!parsed.success) {
      throw DomainError.validation('APPLICATION_INCOMPLETE', 'Заявка заполнена не полностью', {
        missing: collectMissing(parsed.error),
      });
    }

    const data = parsed.data;
    const action: ApplicationAction =
      application.stage === 'CHANGES_REQUESTED' ? 'RESUBMIT' : 'SUBMIT';
    const nextStage = nextApplicationStage(application.stage, action);
    const shopNext = nextShopStatus(shop.status, 'SUBMIT');
    const now = new Date();
    const token = randomBytes(32).toString('base64url');

    const saved = await this.uow.run(async (tx) => {
      const submitted = await this.applications.submit(
        {
          applicationId: application.id,
          stage: nextStage,
          submittedPayload: data as unknown as Record<string, unknown>,
          brandName: data.brand.name,
          contactEmail: data.contact.email,
          categoryIds: [...data.categories.primary, ...data.categories.additional],
          priceFromMinor: data.categories.priceFromMinor,
          priceToMinor: data.categories.priceToMinor,
          publicTokenHash: hashToken(token),
          submittedAt: now,
        },
        tx,
      );

      await this.shops.transition(
        {
          shopId: shop.id,
          from: shop.status,
          to: shopNext,
          action: 'SUBMIT',
          internalReason: null,
          publicMessage: null,
          actorUserId: ownerUserId,
        },
        tx,
      );

      await this.notifications.enqueue(
        {
          eventType: APPLICATION_SUBMITTED_EVENT,
          recipientUserId: ownerUserId,
          recipientEmail: data.contact.email,
          data: {
            displayName: data.contact.name,
            brandName: data.brand.name,
            link: `/for-brands/application/${token}`,
          },
          // Ключ привязан к подаче: повтор запроса не создаст второе письмо.
          idempotencyKey: `${APPLICATION_SUBMITTED_EVENT}:${application.id}:${now.getTime()}`,
        },
        tx,
      );

      return submitted;
    });

    await this.syncPortfolioMedia(ownerUserId, application.id, data.portfolio.works);
    return { status: shopNext, application: await this.withMessages(saved) };
  }

  /** Отзыв заявки заявителем: `POST /api/shops/me/application/withdraw`. */
  async withdraw(ownerUserId: string): Promise<BrandApplicationView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const active = await this.requireActive(shop.id);
    const nextStage = nextApplicationStage(active.stage, 'WITHDRAW');
    const shopNext = nextShopStatus(shop.status, 'WITHDRAW');

    const saved = await this.uow.run(async (tx) => {
      const withdrawn = await this.applications.withdraw(active.id, tx);
      await this.shops.transition(
        {
          shopId: shop.id,
          from: shop.status,
          to: shopNext,
          action: 'WITHDRAW',
          internalReason: null,
          publicMessage: null,
          actorUserId: ownerUserId,
        },
        tx,
      );
      await this.applications.addMessage(
        {
          applicationId: active.id,
          authorRole: 'SYSTEM',
          authorUserId: ownerUserId,
          body: `Заявка отозвана заявителем (стадия ${nextStage}).`,
        },
        tx,
      );
      return withdrawn;
    });

    return this.withMessages(saved);
  }

  /** Сообщение заявителя куратору: `POST /api/shops/me/application/messages`. */
  async postMessage(ownerUserId: string, body: string): Promise<ApplicationMessage> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const active = await this.requireActive(shop.id);
    if (!MESSAGE_ALLOWED_STAGES.includes(active.stage)) {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        `Переписка недоступна для стадии ${active.stage}`,
        { stage: active.stage },
      );
    }
    return this.applications.addMessage({
      applicationId: active.id,
      authorRole: 'APPLICANT',
      authorUserId: ownerUserId,
      body,
    });
  }

  /** Публичный статус и переписка по токену из письма (PUB-26, без входа). */
  async getPublicByToken(token: string): Promise<PublicApplicationView> {
    const application = await this.applications.findByTokenHash(hashToken(token));
    if (!application) {
      throw DomainError.notFound('APPLICATION_TOKEN_INVALID', 'Ссылка на заявку недействительна');
    }
    const messages = await this.applications.listMessages(application.id);
    return {
      stage: application.stage,
      brandName: application.brandName,
      submittedAt: application.submittedAt,
      decisionAt: application.decisionAt,
      reapplyAfter: application.reapplyAfter,
      waitlistReason: application.waitlistReason,
      reviewMessage: application.reviewMessage,
      messages,
    };
  }

  /**
   * Решение куратора по заявке: вызывается из `ShopModerationService.decide` в той же
   * транзакции, что и переход статуса бренда.
   */
  async applyDecision(
    shop: Shop,
    input: ApplicationDecisionInput,
    tx: DbTransaction,
  ): Promise<void> {
    const application = await this.applications.findActive(shop.id, tx);
    if (!application) {
      throw DomainError.notFound('APPLICATION_NOT_FOUND', 'У бренда нет активной заявки');
    }

    const nextStage = nextApplicationStage(application.stage, input.action);
    const now = new Date();
    const reapplyAfter =
      input.action === 'REJECT'
        ? computeReapplyAfter(now, input.reapplyAfterDays ?? DEFAULT_REAPPLY_DAYS)
        : null;

    await this.applications.applyDecision(
      {
        applicationId: application.id,
        stage: nextStage,
        decisionAt: now,
        reapplyAfter,
        waitlistReason: input.action === 'WAITLIST' ? input.publicMessage : null,
        reviewMessage: input.action === 'APPROVE' ? null : input.publicMessage,
      },
      tx,
    );

    if (input.publicMessage) {
      await this.applications.addMessage(
        {
          applicationId: application.id,
          authorRole: 'CURATOR',
          authorUserId: input.actorUserId,
          body: input.publicMessage,
        },
        tx,
      );
    }
  }

  private async findCurrent(shopId: string): Promise<BrandApplicationView | null> {
    const active = await this.applications.findActive(shopId);
    const application = active ?? (await this.applications.findLatest(shopId));
    return application ? this.withMessages(application) : null;
  }

  private async withMessages(application: BrandApplication): Promise<BrandApplicationView> {
    const messages = await this.applications.listMessages(application.id);
    return { ...application, messages };
  }

  private async requireActive(shopId: string): Promise<BrandApplication> {
    const active = await this.applications.findActive(shopId);
    if (!active) {
      throw DomainError.notFound('APPLICATION_NOT_FOUND', 'Активной заявки нет');
    }
    return active;
  }

  /** Новая заявка: после отказа — только по истечении срока повторной подачи. */
  private async startNewDraft(
    shop: Shop,
    payload: Record<string, unknown> | null,
  ): Promise<BrandApplication> {
    const latest = await this.applications.findLatest(shop.id);
    if (latest) {
      if (latest.stage === 'REJECTED') {
        assertCanReapply(latest.reapplyAfter, new Date());
      } else if (latest.stage === 'APPROVED' || latest.stage === 'WAITLISTED') {
        throw DomainError.conflict('APPLICATION_ALREADY_SUBMITTED', 'Заявка уже рассмотрена', {
          stage: latest.stage,
        });
      }
    }
    return this.applications.create({ shopId: shop.id, draftPayload: payload });
  }

  private async syncPortfolioMedia(
    ownerUserId: string,
    applicationId: string,
    works: readonly { readonly mediaIds: readonly string[] }[],
  ): Promise<void> {
    const mediaIds = works.flatMap((work) => work.mediaIds);
    try {
      await this.media.syncApplicationMedia(ownerUserId, applicationId, mediaIds);
    } catch (error) {
      this.logger.warn(
        `Не удалось синхронизировать медиа заявки ${applicationId}: ${String(error)}`,
      );
    }
  }
}

function assertEditable(application: BrandApplication): void {
  if (application.stage === 'SUBMITTED' || application.stage === 'IN_REVIEW') {
    throw DomainError.conflict(
      'APPLICATION_ALREADY_SUBMITTED',
      'Заявка уже отправлена и ждёт решения',
      { stage: application.stage },
    );
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Пути незаполненных полей для `422 APPLICATION_INCOMPLETE`: мастер подсвечивает шаги. */
function collectMissing(error: { issues: readonly { path: readonly PropertyKey[] }[] }): string[] {
  const paths = new Set<string>();
  for (const issue of error.issues) {
    const path = issue.path.map(String).join('.');
    paths.add(path.length > 0 ? path : 'payload');
  }
  return [...paths].slice(0, 20);
}
