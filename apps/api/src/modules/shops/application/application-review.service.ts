import { Injectable } from '@nestjs/common';
import {
  CategoryLookupPort,
  type CategoryRef,
} from '../../../shared/kernel/catalog/category-lookup.port.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { AuthService, isStaffRole } from '../../identity/index.js';
import {
  assertChecklistAllowsApprove,
  assertChecklistComplete,
} from '../domain/application-checklist.js';
import {
  applicationRisk,
  type ApplicationRisk,
  type ApplicationRiskFlag,
} from '../domain/application-risk.js';
import type { ApplicationReason } from '../domain/application-reason.repository.js';
import { ApplicationReasonRepository } from '../domain/application-reason.repository.js';
import type { BrandApplication, BrandApplicationView } from '../domain/application.entity.js';
import { ApplicationRepository } from '../domain/application.repository.js';
import { nextApplicationStage } from '../domain/application-stage.js';
import type { BrandNote } from '../domain/brand-note.entity.js';
import { BrandNoteRepository } from '../domain/brand-note.repository.js';
import type { Shop, ShopModerationEvent } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import {
  QUEUE_DEFAULT_STAGES,
  type ApplicationDecisionBody,
  type ApplicationQueueQuery,
} from './dto/application-review.dto.js';
import { ShopModerationService, type BrandOwnerSummary } from './shop-moderation.service.js';

/** Элемент очереди заявок (этап 3.2, `ADM-02`): заявка, бренд, риск и куратор. */
export interface ApplicationQueueItem {
  readonly application: BrandApplication;
  readonly shop: Shop;
  readonly owner: BrandOwnerSummary;
  readonly curator: BrandOwnerSummary | null;
  readonly risk: ApplicationRisk;
  readonly riskFlags: readonly ApplicationRiskFlag[];
  readonly categories: readonly CategoryRef[];
}

/** Карточка рассмотрения заявки (этап 3.2, `ADM-03`): всё для решения куратора. */
export interface ApplicationReviewView {
  readonly application: BrandApplicationView;
  readonly shop: Shop;
  readonly owner: BrandOwnerSummary;
  readonly curator: BrandOwnerSummary | null;
  readonly risk: ApplicationRisk;
  readonly riskFlags: readonly ApplicationRiskFlag[];
  readonly categories: readonly CategoryRef[];
  readonly events: readonly ShopModerationEvent[];
  readonly notes: readonly BrandNote[];
}

/**
 * Очередь заявок, назначение куратора и решение с чек-листом (этап 3.2, `ADM-02/03`).
 * Переход статуса бренда и стадии заявки выполняет `ShopModerationService.decide`.
 */
@Injectable()
export class ApplicationReviewService {
  constructor(
    private readonly applications: ApplicationRepository,
    private readonly shops: ShopRepository,
    private readonly moderation: ShopModerationService,
    private readonly reasons: ApplicationReasonRepository,
    private readonly notes: BrandNoteRepository,
    private readonly identity: AuthService,
    private readonly categories: CategoryLookupPort,
  ) {}

  /** Словарь внутренних причин решения (ADF-02). */
  listReasons(): Promise<ApplicationReason[]> {
    return this.reasons.listActive();
  }

  /** Очередь заявок: по умолчанию ждущие решения, старые — первыми. */
  async queue(
    query: ApplicationQueueQuery,
    principalUserId: string,
  ): Promise<ApplicationQueueItem[]> {
    const stages = query.stage ? [query.stage] : [...QUEUE_DEFAULT_STAGES];
    const curatorUserId = resolveCuratorFilter(query.curator, principalUserId);
    const applications = await this.applications.listQueue({
      stages,
      ...(curatorUserId !== undefined ? { curatorUserId } : {}),
    });
    if (applications.length === 0) {
      return [];
    }

    const shops = await this.shops.findByIds([...new Set(applications.map((a) => a.shopId))]);
    const shopById = new Map(shops.map((shop) => [shop.id, shop]));
    const emails = await this.emails(applications, shopById);
    const categoryById = await this.categoryMap(applications.flatMap((a) => a.categoryIds));
    const rejected = new Map<string, boolean>();
    for (const shopId of new Set(applications.map((a) => a.shopId))) {
      rejected.set(shopId, await this.applications.hasRejected(shopId));
    }

    const items: ApplicationQueueItem[] = [];
    for (const application of applications) {
      const shop = shopById.get(application.shopId);
      if (!shop) {
        continue;
      }
      const categories = application.categoryIds.flatMap((id) => {
        const category = categoryById.get(id);
        return category ? [category] : [];
      });
      const { risk, flags } = applicationRisk({
        categoryIds: application.categoryIds,
        riskyCategoryIds: categories.filter((c) => c.risky).map((c) => c.id),
        previousRejected: rejected.get(application.shopId) ?? false,
      });
      if (query.risk && query.risk !== risk) {
        continue;
      }
      items.push({
        application,
        shop,
        owner: { userId: shop.ownerUserId, email: emails.get(shop.ownerUserId) ?? null },
        curator: curatorOf(application, emails),
        risk,
        riskFlags: flags,
        categories,
      });
    }
    return items;
  }

  /** Карточка рассмотрения: заявка с перепиской, история решений и заметки staff. */
  async getReview(applicationId: string): Promise<ApplicationReviewView> {
    const application = await this.requireApplication(applicationId);
    const [shop] = await this.shops.findByIds([application.shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    const [messages, events, notes, categories, previousRejected] = await Promise.all([
      this.applications.listMessages(application.id),
      this.shops.listModerationEvents(shop.id),
      this.notes.listByShop(shop.id),
      this.categories.resolve(application.categoryIds),
      this.applications.hasRejected(shop.id),
    ]);
    const emails = await this.emails([application], new Map([[shop.id, shop]]));
    const { risk, flags } = applicationRisk({
      categoryIds: application.categoryIds,
      riskyCategoryIds: categories.filter((c) => c.risky).map((c) => c.id),
      previousRejected,
    });
    return {
      application: { ...application, messages },
      shop,
      owner: { userId: shop.ownerUserId, email: emails.get(shop.ownerUserId) ?? null },
      curator: curatorOf(application, emails),
      risk,
      riskFlags: flags,
      categories,
      events,
      notes,
    };
  }

  /**
   * Назначение куратора: без `curatorUserId` сотрудник берёт заявку в работу сам.
   * `SUBMITTED → IN_REVIEW` (действие `TAKE`), повторное назначение стадию не меняет.
   */
  async assign(
    adminUserId: string,
    applicationId: string,
    curatorUserId?: string,
  ): Promise<ApplicationReviewView> {
    const application = await this.requireApplication(applicationId);
    const target = curatorUserId ?? adminUserId;
    if (target !== adminUserId) {
      const account = await this.identity.getAccount(target);
      if (!account) {
        throw DomainError.notFound('ACCOUNT_NOT_FOUND', 'Сотрудник не найден');
      }
      if (!account.roles.some(isStaffRole)) {
        throw DomainError.validation(
          'ASSIGNEE_NOT_STAFF',
          'Назначить куратором можно только сотрудника',
          { curatorUserId: target },
        );
      }
    }
    if (application.stage !== 'SUBMITTED' && application.stage !== 'IN_REVIEW') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        `Нельзя назначить куратора для стадии ${application.stage}`,
        { stage: application.stage },
      );
    }
    const stage =
      application.stage === 'SUBMITTED'
        ? nextApplicationStage(application.stage, 'TAKE')
        : undefined;
    await this.applications.assign({
      applicationId,
      curatorUserId: target,
      ...(stage ? { stage } : {}),
    });
    return this.getReview(applicationId);
  }

  /**
   * Решение по заявке с чек-листом (этап 3.2): причина из словаря обязательна всегда,
   * публичное сообщение — для уточнений, отказа и листа ожидания.
   */
  async decide(
    adminUserId: string,
    applicationId: string,
    body: ApplicationDecisionBody,
  ): Promise<ApplicationReviewView> {
    const application = await this.requireApplication(applicationId);
    const [shop] = await this.shops.findByIds([application.shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    if (shop.ownerUserId === adminUserId) {
      throw DomainError.forbidden('OWN_SHOP_MODERATION', 'Нельзя модерировать свой бренд');
    }

    const checklist = assertChecklistComplete(body.checklist);
    if (body.action === 'APPROVE') {
      assertChecklistAllowsApprove(checklist);
    }
    const reasonCode = await this.requireReason(body.reasonCode, body.action);

    await this.moderation.decide(adminUserId, shop.id, {
      action: body.action,
      internalReason: body.internalReason,
      publicMessage: body.publicMessage,
      reapplyAfterDays: body.reapplyAfterDays,
      reasonCode,
      checklist,
    });
    return this.getReview(applicationId);
  }


  private async requireApplication(applicationId: string): Promise<BrandApplication> {
    const application = await this.applications.findById(applicationId);
    if (!application) {
      throw DomainError.notFound('APPLICATION_NOT_FOUND', 'Заявка не найдена');
    }
    return application;
  }

  /** Код причины из словаря: обязателен, активен и уместен для действия. */
  private async requireReason(
    code: string | undefined,
    action: ApplicationDecisionBody['action'],
  ): Promise<string> {
    if (!code) {
      throw DomainError.validation('MODERATION_REASON_REQUIRED', 'Укажите причину решения', {
        action,
      });
    }
    const reason = await this.reasons.findByCode(code);
    if (!reason || !reason.isActive || (reason.action !== null && reason.action !== action)) {
      throw DomainError.validation('APPLICATION_REASON_UNKNOWN', 'Неизвестный код причины', {
        reasonCode: code,
        action,
      });
    }
    return reason.code;
  }

  private async emails(
    applications: readonly BrandApplication[],
    shopById: ReadonlyMap<string, Shop>,
  ): Promise<Map<string, string | null>> {
    const userIds = new Set<string>();
    for (const application of applications) {
      const shop = shopById.get(application.shopId);
      if (shop) {
        userIds.add(shop.ownerUserId);
      }
      if (application.curatorUserId) {
        userIds.add(application.curatorUserId);
      }
    }
    const result = new Map<string, string | null>();
    for (const userId of userIds) {
      const account = await this.identity.getAccount(userId);
      result.set(userId, account?.email ?? null);
    }
    return result;
  }

  private async categoryMap(ids: readonly string[]): Promise<Map<string, CategoryRef>> {
    const categories = await this.categories.resolve([...new Set(ids)]);
    return new Map(categories.map((category) => [category.id, category]));
  }
}

/** `curator=me` — текущий сотрудник, `curator=none` — неназначенные, иначе id. */
function resolveCuratorFilter(
  curator: string | undefined,
  principalUserId: string,
): string | null | undefined {
  if (curator === undefined) {
    return undefined;
  }
  if (curator === 'me') {
    return principalUserId;
  }
  if (curator === 'none') {
    return null;
  }
  return curator;
}

function curatorOf(
  application: BrandApplication,
  emails: ReadonlyMap<string, string | null>,
): BrandOwnerSummary | null {
  return application.curatorUserId
    ? { userId: application.curatorUserId, email: emails.get(application.curatorUserId) ?? null }
    : null;
}

