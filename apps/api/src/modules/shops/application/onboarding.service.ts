import { Injectable } from '@nestjs/common';
import { BrandCatalogPort } from '../../../shared/kernel/catalog/brand-catalog.port.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { AuthService } from '../../identity/index.js';
import type { AgreementDocument } from '../domain/agreement.entity.js';
import { AgreementRepository } from '../domain/agreement.repository.js';
import {
  createOnboardingSteps,
  type OnboardingStep,
  type OnboardingStepCode,
} from '../domain/onboarding-checklist.js';
import type { OnboardingChecklist } from '../domain/onboarding-checklist.entity.js';
import { OnboardingChecklistRepository } from '../domain/onboarding-checklist.repository.js';
import {
  assertCanGoLive,
  computeOnboardingSteps,
  onboardingBlockers,
  onboardingProgress,
  stepsChanged,
  type OnboardingFacts,
  type OnboardingProgress,
} from '../domain/onboarding-progress.js';
import {
  VerificationProvider,
  type VerificationAction,
  type VerificationMode,
} from '../domain/ports/verification-provider.port.js';
import type {
  VerificationCase,
  VerificationDocument,
  VerificationStatus,
} from '../domain/verification.entity.js';
import { VerificationCaseRepository } from '../domain/verification.repository.js';
import type { Shop, ShopStatus } from '../domain/shop.entity.js';
import { ShopsService } from './shops.service.js';

/** Версия договора с отметкой о принятии брендом (`STU-33`). */
export interface AgreementDocumentView extends AgreementDocument {
  readonly acceptedAt: Date | null;
}

export interface OnboardingAgreementView {
  readonly currentVersion: string | null;
  readonly acceptedVersion: string | null;
  readonly acceptedAt: Date | null;
}

export interface OnboardingVerificationView {
  readonly status: VerificationStatus;
  readonly provider: string;
  /** Режим заглушки: `auto` подтверждает сразу, `manual` ждёт решения (`ST-03`). */
  readonly mode: VerificationMode;
  readonly providerReference: string | null;
  readonly documents: readonly VerificationDocument[];
  readonly startedAt: Date;
  readonly reviewedAt: Date | null;
}

/** Онбординг бренда (этап 3.3, `STU-02/03/33`): чек-лист, прогресс, блокеры и документы. */
export interface OnboardingView {
  readonly shopId: string;
  readonly status: ShopStatus;
  readonly steps: readonly OnboardingStep[];
  readonly progress: OnboardingProgress;
  /** Незакрытые обязательные шаги: без них go-live запрещён. */
  readonly blockers: readonly OnboardingStepCode[];
  readonly canGoLive: boolean;
  readonly goLiveRequestedAt: Date | null;
  readonly agreement: OnboardingAgreementView;
  readonly verification: OnboardingVerificationView | null;
  readonly documents: readonly AgreementDocumentView[];
}

/**
 * Онбординг до первой продажи (этап 3.3, PRODUCT_MAP §4.2): договор продавца,
 * KYC/KYB через порт `VerificationProvider` и go-live review. Статусы шагов
 * считаются из фактов бренда и сохраняются в чек-лист — прогресс виден в Brand 360.
 */
@Injectable()
export class OnboardingService {
  constructor(
    private readonly shopService: ShopsService,
    private readonly onboarding: OnboardingChecklistRepository,
    private readonly agreements: AgreementRepository,
    private readonly verification: VerificationCaseRepository,
    private readonly provider: VerificationProvider,
    private readonly catalog: BrandCatalogPort,
    private readonly accounts: AuthService,
  ) {}

  /** `GET /api/studio/onboarding`: чек-лист с прогрессом, блокерами и документами. */
  async getOnboarding(ownerUserId: string): Promise<OnboardingView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const checklist = await this.requireChecklist(shop);
    return this.buildView(shop, checklist);
  }

  /** `POST /api/studio/documents/:version/accept`: принятие версии договора (`STF-05`). */
  async acceptDocument(ownerUserId: string, version: string): Promise<OnboardingView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const checklist = await this.requireChecklist(shop);
    const document = await this.agreements.findActiveByVersion(version);
    if (!document) {
      throw DomainError.notFound('AGREEMENT_VERSION_NOT_FOUND', 'Версия договора не найдена', {
        version,
      });
    }
    await this.agreements.accept({
      shopId: shop.id,
      documentId: document.id,
      version: document.version,
      acceptedByUserId: ownerUserId,
    });
    return this.buildView(shop, checklist);
  }

  /** `POST /api/studio/verification/start`: старт KYC/KYB (`STF-04`); повтор идемпотентен. */
  async startVerification(ownerUserId: string): Promise<OnboardingView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const checklist = await this.requireChecklist(shop);
    const existing = await this.verification.findByShop(shop.id);
    if (existing?.status === 'VERIFIED') {
      return this.buildView(shop, checklist);
    }
    const emails = await this.shopService.getOwnerEmails([ownerUserId]);
    const snapshot = await this.provider.start({
      shopId: shop.id,
      brandName: shop.name,
      contactEmail: emails.get(ownerUserId) ?? null,
    });
    await this.verification.save({
      shopId: shop.id,
      status: snapshot.status,
      provider: this.provider.name,
      providerReference: snapshot.providerReference,
      documents: snapshot.documents,
      startedAt: existing?.startedAt ?? new Date(),
      reviewedAt: snapshot.status === 'PENDING' ? null : new Date(),
    });
    return this.buildView(shop, checklist);
  }

  /**
   * `POST /api/studio/verification/refresh`: опрос статуса у провайдера.
   * В fake-режиме `manual` действие `approve`/`decline` имитирует решение провайдера.
   */
  async refreshVerification(
    ownerUserId: string,
    action?: VerificationAction,
  ): Promise<OnboardingView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const checklist = await this.requireChecklist(shop);
    const existing = await this.verification.findByShop(shop.id);
    if (!existing) {
      throw DomainError.notFound('VERIFICATION_NOT_STARTED', 'Проверка ещё не начата');
    }
    if (this.provider.mode === 'auto' && action) {
      throw DomainError.conflict(
        'VERIFICATION_NOT_REQUIRED',
        'Верификация в auto-режиме подтверждается автоматически',
      );
    }
    const snapshot = await this.provider.refresh({
      shopId: shop.id,
      providerReference: existing.providerReference,
      currentStatus: existing.status,
      ...(action ? { action } : {}),
    });
    await this.verification.save({
      shopId: shop.id,
      status: snapshot.status,
      provider: this.provider.name,
      providerReference: snapshot.providerReference,
      documents: snapshot.documents,
      startedAt: existing.startedAt,
      reviewedAt: snapshot.status === 'PENDING' ? null : new Date(),
    });
    return this.buildView(shop, checklist);
  }

  /**
   * `POST /api/studio/go-live`: отправка на go-live review (`STF-06`).
   * Без принятого договора и пройденной верификации — `409 ONBOARDING_INCOMPLETE`.
   */
  async goLive(ownerUserId: string): Promise<OnboardingView> {
    const shop = await this.shopService.getMyShop(ownerUserId);
    const checklist = await this.requireChecklist(shop);
    const view = await this.buildView(shop, checklist);
    assertCanGoLive(view.steps);
    if (view.goLiveRequestedAt !== null) {
      return view;
    }
    const updated = await this.onboarding.markGoLive(shop.id, new Date());
    return this.buildView(shop, updated);
  }

  /**
   * Чек-лист есть у одобренного бренда: его создаёт `ShopModerationService.decide`.
   * Бренды, одобренные до этапа 3.2, получают чек-лист при первом открытии онбординга.
   */
  private async requireChecklist(shop: Shop): Promise<OnboardingChecklist> {
    const existing = await this.onboarding.findByShop(shop.id);
    if (existing) {
      return existing;
    }
    if (shop.status !== 'ACTIVE') {
      throw DomainError.notFound(
        'ONBOARDING_NOT_STARTED',
        'Онбординг доступен после одобрения заявки',
      );
    }
    return this.onboarding.createIfMissing(shop.id, createOnboardingSteps());
  }

  private async buildView(shop: Shop, checklist: OnboardingChecklist): Promise<OnboardingView> {
    const [documents, accepted, verification, stats, owner] = await Promise.all([
      this.agreements.listActiveDocuments(),
      this.agreements.listAccepted(shop.id),
      this.verification.findByShop(shop.id),
      this.catalog.productStats(shop.id),
      this.accounts.getAccount(shop.ownerUserId),
    ]);
    const current = documents[0] ?? null;
    const acceptedByVersion = new Map(accepted.map((item) => [item.version, item]));
    const currentAccepted = current ? acceptedByVersion.get(current.version) ?? null : null;

    const facts: OnboardingFacts = {
      agreementAccepted: currentAccepted !== null,
      verificationVerified: verification?.status === 'VERIFIED',
      brandSpaceFilled: brandSpaceFilled(shop),
      deliveryConfigured: deliveryConfigured(shop),
      policiesFilled: policiesFilled(shop),
      publishedProducts: stats.published,
      // Выплаты подключаются на этапе 9.3; 2FA — этап 3.5: шаг закрывается 2FA владельца.
      payoutsConnected: false,
      twoFactorEnabled: owner?.mfaEnabled ?? false,
      goLiveRequested: checklist.goLiveRequestedAt !== null,
    };
    const steps = computeOnboardingSteps(facts);
    const saved = stepsChanged(checklist.steps, steps)
      ? await this.onboarding.updateSteps(shop.id, steps)
      : checklist;
    const blockers = onboardingBlockers(steps);

    return {
      shopId: shop.id,
      status: shop.status,
      steps,
      progress: onboardingProgress(steps),
      blockers,
      canGoLive: blockers.length === 0 && saved.goLiveRequestedAt === null,
      goLiveRequestedAt: saved.goLiveRequestedAt,
      agreement: {
        currentVersion: current?.version ?? null,
        acceptedVersion: currentAccepted?.version ?? null,
        acceptedAt: currentAccepted?.acceptedAt ?? null,
      },
      verification: verification ? toVerificationView(verification, this.provider.mode) : null,
      documents: documents.map((document) => ({
        ...document,
        acceptedAt: acceptedByVersion.get(document.version)?.acceptedAt ?? null,
      })),
    };
  }
}

function toVerificationView(
  row: VerificationCase,
  mode: VerificationMode,
): OnboardingVerificationView {
  return {
    status: row.status,
    provider: row.provider,
    mode,
    providerReference: row.providerReference,
    documents: row.documents,
    startedAt: row.startedAt,
    reviewedAt: row.reviewedAt,
  };
}

/** Brand Space заполнен: лого, обложка и история бренда (`STF-07`). */
function brandSpaceFilled(shop: Shop): boolean {
  const logo = shop.logoUrl ?? shop.logoMediaId;
  const cover = shop.coverUrl ?? shop.coverMediaId;
  return Boolean(logo && cover && shop.story?.trim());
}

/**
 * Доставка настроена (`STF-34`): указан город отправки и хотя бы один способ
 * получения — платная доставка или адрес самовывоза.
 */
function deliveryConfigured(shop: Shop): boolean {
  if (!shop.city) {
    return false;
  }
  return shop.shippingPriceMinor > 0 || Boolean(shop.pickupAddress?.trim());
}

/** Политики заданы (`STF-37`): возврат и сроки изготовления. */
function policiesFilled(shop: Shop): boolean {
  return Boolean(shop.returnPolicy?.trim() && shop.productionTerms?.trim());
}
