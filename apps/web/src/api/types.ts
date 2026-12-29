import type { Order, OrderStatus } from './orders-types';

export type Role = 'BUYER' | 'SELLER' | 'ADMIN' | 'MODERATOR' | 'EDITOR';
export type StaffRole = 'ADMIN' | 'MODERATOR' | 'EDITOR';
export type AccountStatus = 'ACTIVE' | 'BLOCKED' | 'DELETED';

/** Сотрудник в админке: роли — только staff, `BUYER`/`SELLER` API не отдаёт. */
export interface StaffMember {
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly StaffRole[];
}

export interface AuthUser {
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly Role[];
}

/** Состояние 2FA аккаунта (этап 3.5, `ACCF-04`): флаг включения, требование роли и остаток кодов. */
export interface MfaStatus {
  readonly enabled: boolean;
  readonly required: boolean;
  readonly recoveryCodesLeft: number;
  readonly requiredAt: string | null;
}

export interface MeResponse extends AuthUser {
  readonly status: AccountStatus;
  readonly mfa: MfaStatus;
}

/** Ответ `POST /auth/login` при включённой 2FA: сессии ещё нет, нужен код (`AUTH-06`). */
export interface MfaChallengeResponse {
  readonly mfaRequired: true;
  readonly challengeToken: string;
}

export interface MfaSetup {
  readonly secret: string;
  readonly otpauthUri: string;
}

export interface MfaVerify {
  readonly recoveryCodes: readonly string[];
}

export interface Profile {
  readonly id: string;
  readonly accountId: string;
  readonly displayName: string | null;
  readonly phone: string | null;
  readonly avatarUrl: string | null;
}

/** Адрес доставки покупателя (этап 2 «Кабинеты v1»). */
export interface Address {
  readonly id: string;
  readonly accountId: string;
  readonly recipientName: string;
  readonly phone: string;
  readonly city: string;
  readonly street: string;
  readonly building: string | null;
  readonly apartment: string | null;
  readonly postalCode: string | null;
  readonly comment: string | null;
  readonly isDefault: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AuthResponse {
  readonly user: AuthUser;
  readonly profile: Profile;
}

export type ShopStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'CLOSED'
  | 'PENDING_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'REJECTED'
  | 'WAITLISTED'
  | 'ON_VACATION'
  | 'RESTRICTED';

/** Режим отпуска бренда (этап 3.6, `STF-59`): скрыть покупку или принимать с сроком. */
export type VacationMode = 'HIDE_BUY' | 'EXTEND_LEAD_TIME';

/** Статус отпуска бренда (`BRD-13`): его отдают витрина и карточка товара. */
export interface PublicVacation {
  readonly state: 'SCHEDULED' | 'ACTIVE';
  readonly from: string;
  readonly to: string;
  readonly mode: VacationMode;
  readonly message: string | null;
  /** Покупка скрыта: активный отпуск в режиме `HIDE_BUY`. */
  readonly hidesBuy: boolean;
}

/** Ответ `POST /api/studio/vacation`: статус бренда и его отпуск. */
export interface VacationStateView {
  readonly status: ShopStatus;
  readonly vacation: PublicVacation | null;
}

/** Ответ `POST /api/studio/close-request`: сколько заказов держат бренд открытым. */
export interface CloseRequestView {
  readonly status: ShopStatus;
  readonly closeRequestedAt: string | null;
  readonly closedAt: string | null;
  readonly openOrders: number;
}

export interface Shop {
  readonly id: string;
  readonly ownerUserId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  /** Пространство бренда: публичные поля витрины (этап 5 «Демо v1»). */
  readonly story: string | null;
  readonly specialization: string | null;
  readonly productionInfo: string | null;
  readonly productionTerms: string | null;
  readonly websiteUrl: string | null;
  readonly coverUrl: string | null;
  readonly logoMediaId: string | null;
  readonly coverMediaId: string | null;
  readonly socialLinks: readonly string[];
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly contactPhone: string | null;
  readonly pickupAddress: string | null;
  readonly returnPolicy: string | null;
  readonly status: ShopStatus;
  readonly isHidden: boolean;
  /** Отпуск бренда (этап 3.6): окно, режим и сообщение покупателям. */
  readonly vacationFrom: string | null;
  readonly vacationTo: string | null;
  readonly vacationMode: VacationMode | null;
  readonly vacationMessage: string | null;
  /** Запрос закрытия бренда (`STF-66`): новые заказы блокируются сразу. */
  readonly closeRequestedAt: string | null;
  readonly closedAt: string | null;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ShopWithUserResponse {
  readonly shop: Shop;
  readonly user: AuthUser;
}

/** Публичная витрина бренда: API не отдаёт владельца и контакты. */
export interface PublicShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly story: string | null;
  readonly specialization: string | null;
  readonly productionInfo: string | null;
  readonly productionTerms: string | null;
  readonly websiteUrl: string | null;
  readonly coverUrl: string | null;
  readonly socialLinks: readonly string[];
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly returnPolicy: string | null;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
  /** Статус отпуска (`BRD-13`, этап 3.6): `null` — бренд не в отпуске. */
  readonly vacation: PublicVacation | null;
  /** Принимает ли бренд новые заказы: `false` — отпуск `HIDE_BUY` или запрошено закрытие. */
  readonly acceptingOrders: boolean;
}

/** Стадии заявки бренда (этап 3.1, PRODUCT_MAP §5.1). */
export type ApplicationStage =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'WAITLISTED'
  | 'WITHDRAWN';

export type ApplicationMessageAuthor = 'APPLICANT' | 'CURATOR' | 'SYSTEM';

export interface ApplicationMessage {
  readonly id: string;
  readonly applicationId: string;
  readonly authorRole: ApplicationMessageAuthor;
  readonly authorUserId: string | null;
  readonly body: string;
  readonly createdAt: string;
}

export type ProductionKind =
  | 'OWN'
  | 'PARTNER'
  | 'HANDMADE'
  | 'SMALL_BATCH'
  | 'INDUSTRIAL_AUTHOR';

export type LegalEntityType = 'SELF_EMPLOYED' | 'IP' | 'LLC' | 'OTHER';

/** Работа портфолио: 5–15 работ, у каждой минимум один файл `media`. */
export interface PortfolioWork {
  readonly title?: string;
  readonly materials?: string;
  readonly technique?: string;
  readonly maker?: string;
  readonly mediaIds?: readonly string[];
}

/**
 * Блоки заявки (PRODUCT_MAP §4.1). Черновик заполняется частично, поэтому все
 * поля необязательны; полноту проверяет сервер при подаче (`422 APPLICATION_INCOMPLETE`).
 */
export interface ApplicationPayload {
  readonly contact?: {
    readonly name?: string;
    readonly role?: string;
    readonly email?: string;
    readonly phone?: string;
  };
  readonly brand?: {
    readonly name?: string;
    readonly year?: number;
    readonly country?: string;
    readonly websiteUrl?: string;
    readonly socialLinks?: readonly string[];
    readonly description?: string;
    readonly aesthetics?: string;
  };
  readonly legal?: {
    readonly entityType?: LegalEntityType;
    readonly registrationData?: string;
    readonly country?: string;
  };
  readonly categories?: {
    readonly primary?: readonly string[];
    readonly additional?: readonly string[];
    readonly priceFromMinor?: number;
    readonly priceToMinor?: number;
  };
  readonly portfolio?: { readonly works?: readonly PortfolioWork[] };
  readonly authorship?: {
    readonly statement?: string;
    readonly imageRightsConfirmed?: boolean;
    readonly trademark?: string | null;
    readonly collaborations?: string | null;
  };
  readonly production?: {
    readonly where?: string;
    readonly kind?: ProductionKind;
    readonly capacityPerMonth?: number;
  };
  readonly logistics?: {
    readonly shipFromCity?: string;
    readonly deliveryZones?: readonly string[];
    readonly carriers?: readonly string[];
    readonly handlingDays?: number;
  };
  readonly policies?: { readonly returnsStandard?: boolean; readonly sla?: boolean };
  readonly consents?: { readonly marketplaceRules?: boolean; readonly personalData?: boolean };
  readonly extra?: {
    readonly press?: string | null;
    readonly exhibitions?: string | null;
    readonly recommendations?: string | null;
  };
}

/** Заявка бренда v2, как её отдаёт API (этап 3.1). */
export interface BrandApplication {
  readonly id: string;
  readonly shopId: string;
  readonly stage: ApplicationStage;
  readonly draftPayload: ApplicationPayload | null;
  readonly submittedPayload: ApplicationPayload | null;
  readonly brandName: string | null;
  readonly contactEmail: string | null;
  readonly categoryIds: readonly string[];
  readonly priceFromMinor: number | null;
  readonly priceToMinor: number | null;
  readonly publicTokenHash: string | null;
  readonly submittedAt: string | null;
  readonly decisionAt: string | null;
  readonly reapplyAfter: string | null;
  readonly waitlistReason: string | null;
  readonly reviewMessage: string | null;
  /** Назначенный куратор (этап 3.2, ADM-02). */
  readonly curatorUserId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly ApplicationMessage[];
}

export interface MyBrandApplication {
  readonly status: ShopStatus;
  readonly application: BrandApplication | null;
}

/** Публичный статус заявки по токену из письма (PUB-26, без входа). */
export interface PublicApplication {
  readonly stage: ApplicationStage;
  readonly brandName: string | null;
  readonly submittedAt: string | null;
  readonly decisionAt: string | null;
  readonly reapplyAfter: string | null;
  readonly waitlistReason: string | null;
  readonly reviewMessage: string | null;
  readonly messages: readonly ApplicationMessage[];
}

export type BrandModerationAction =
  | 'APPROVE'
  | 'REQUEST_CHANGES'
  | 'REJECT'
  | 'WAITLIST'
  | 'SUSPEND'
  | 'REINSTATE'
  | 'RECHECK';

export interface BrandDecisionInput {
  readonly action: BrandModerationAction;
  readonly internalReason?: string;
  readonly publicMessage?: string;
  /** Срок повторной подачи после отказа, дней (по умолчанию 90). */
  readonly reapplyAfterDays?: number;
}

export interface ShopModerationEvent {
  readonly id: string;
  readonly shopId: string;
  readonly fromStatus: ShopStatus;
  readonly toStatus: ShopStatus;
  readonly action: string;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  /** Код причины из словаря `ApplicationReason` (этап 3.2, ADF-02). */
  readonly reasonCode: string | null;
  /** Чек-лист критериев заявки на момент решения (этап 3.2, ADM-03). */
  readonly checklist: ApplicationChecklist | null;
  readonly actorUserId: string;
  readonly createdAt: string;
}

export interface BrandQueueItem {
  readonly shop: Shop;
  readonly application: BrandApplication | null;
  readonly owner: { readonly userId: string; readonly email: string | null };
}

export interface BrandReview {
  readonly shop: Shop;
  readonly application: BrandApplication | null;
  readonly events: readonly ShopModerationEvent[];
}

/** Риск заявки в очереди куратора (этап 3.2, ADM-02). */
export type ApplicationRisk = 'HIGH' | 'LOW';

export type ApplicationRiskFlag = 'RISK_CATEGORY' | 'REAPPLY';

/** Критерии чек-листа заявки (PRODUCT_MAP §4.1, ADM-03). */
export type ApplicationChecklistCriterion =
  | 'identity'
  | 'authorship'
  | 'imageRights'
  | 'quality'
  | 'assortment'
  | 'categories'
  | 'fulfillment'
  | 'visualQuality';

export type ChecklistResult = 'PASS' | 'FAIL';

export type ApplicationChecklist = Readonly<Record<ApplicationChecklistCriterion, ChecklistResult>>;

export interface ApplicationCategoryRef {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly risky: boolean;
}

/** Заявка без переписки: элемент очереди куратора. */
export type BrandApplicationSummary = Omit<BrandApplication, 'messages'>;

export interface ApplicationQueueItem {
  readonly application: BrandApplicationSummary;
  readonly shop: Shop;
  readonly owner: { readonly userId: string; readonly email: string | null };
  readonly curator: { readonly userId: string; readonly email: string | null } | null;
  readonly risk: ApplicationRisk;
  readonly riskFlags: readonly ApplicationRiskFlag[];
  readonly categories: readonly ApplicationCategoryRef[];
}

/** Карточка рассмотрения заявки (этап 3.2, ADM-03). */
export interface ApplicationReview {
  readonly application: BrandApplication;
  readonly shop: Shop;
  readonly owner: { readonly userId: string; readonly email: string | null };
  readonly curator: { readonly userId: string; readonly email: string | null } | null;
  readonly risk: ApplicationRisk;
  readonly riskFlags: readonly ApplicationRiskFlag[];
  readonly categories: readonly ApplicationCategoryRef[];
  readonly events: readonly ShopModerationEvent[];
  readonly notes: readonly BrandNote[];
}

export interface ApplicationReason {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly action: string | null;
  readonly isActive: boolean;
}

export type ApplicationDecisionAction = 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT' | 'WAITLIST';

export interface ApplicationDecisionInput {
  readonly action: ApplicationDecisionAction;
  readonly reasonCode?: string;
  readonly internalReason?: string;
  readonly publicMessage?: string;
  readonly reapplyAfterDays?: number;
  readonly checklist?: Partial<Record<ApplicationChecklistCriterion, ChecklistResult>>;
}

/** Внутренняя заметка staff о бренде (этап 3.2, ADF-03). */
export interface BrandNote {
  readonly id: string;
  readonly shopId: string;
  readonly authorUserId: string;
  readonly body: string;
  readonly createdAt: string;
}

export interface OnboardingStep {
  readonly code: string;
  readonly title: string;
  readonly status: 'PENDING' | 'DONE';
}

export interface OnboardingChecklist {
  readonly id: string;
  readonly shopId: string;
  readonly steps: readonly OnboardingStep[];
  readonly goLiveRequestedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Онбординг бренда до первой продажи (этап 3.3, `STU-02/03/33`). */
export type OnboardingStepCode =
  | 'AGREEMENT'
  | 'VERIFICATION'
  | 'BRAND_SPACE'
  | 'DELIVERY'
  | 'POLICIES'
  | 'PRODUCTS'
  | 'PAYOUTS'
  | 'TWO_FACTOR'
  | 'GO_LIVE';

export interface OnboardingProgress {
  readonly done: number;
  readonly total: number;
  readonly percent: number;
}

/** Версия договора продавца с отметкой о принятии брендом (`STU-33`). */
export interface AgreementDocumentView {
  readonly id: string;
  readonly version: string;
  readonly title: string;
  readonly body: string;
  readonly isDraft: boolean;
  readonly isActive: boolean;
  readonly publishedAt: string;
  readonly acceptedAt: string | null;
}

export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export type VerificationDocumentStatus = 'REQUIRED' | 'UPLOADED' | 'ACCEPTED' | 'REJECTED';

export interface VerificationDocument {
  readonly code: string;
  readonly title: string;
  readonly status: VerificationDocumentStatus;
}

/** Статус KYC/KYB бренда (`STU-03`): провайдер — заглушка `ST-03` до решения `D-09`. */
export interface OnboardingVerification {
  readonly status: VerificationStatus;
  readonly provider: string;
  readonly mode: 'auto' | 'manual';
  readonly providerReference: string | null;
  readonly documents: readonly VerificationDocument[];
  readonly startedAt: string;
  readonly reviewedAt: string | null;
}

export interface OnboardingView {
  readonly shopId: string;
  readonly status: ShopStatus;
  readonly steps: readonly OnboardingStep[];
  readonly progress: OnboardingProgress;
  readonly blockers: readonly OnboardingStepCode[];
  readonly canGoLive: boolean;
  readonly goLiveRequestedAt: string | null;
  readonly agreement: {
    readonly currentVersion: string | null;
    readonly acceptedVersion: string | null;
    readonly acceptedAt: string | null;
  };
  readonly verification: OnboardingVerification | null;
  readonly documents: readonly AgreementDocumentView[];
}

/** Роль в команде бренда (этап 3.4, PRODUCT_MAP §4.10). */
export type ShopRole =
  | 'SHOP_OWNER'
  | 'SHOP_ADMIN'
  | 'SHOP_CATALOG'
  | 'SHOP_ORDERS'
  | 'SHOP_FINANCE'
  | 'SHOP_VIEWER';

/** Роли, которые выдаются приглашением: владелец один и назначается брендом. */
export type InvitableShopRole = Exclude<ShopRole, 'SHOP_OWNER'>;

/** Действия кабинета бренда: строки матрицы PRODUCT_MAP §4.10. */
export type ShopAction =
  | 'BRAND_SPACE'
  | 'CATALOG'
  | 'ORDERS'
  | 'RETURNS'
  | 'PAYOUTS'
  | 'REQUISITES'
  | 'ANALYTICS'
  | 'TEAM'
  | 'AGREEMENT';

export type ShopAccess = 'FULL' | 'READ' | 'NONE';

export interface ShopAccessView {
  readonly shopId: string;
  readonly role: ShopRole;
  readonly roleLabel: string;
  readonly permissions: Readonly<Record<ShopAction, ShopAccess>>;
}

export interface TeamMember {
  readonly accountId: string;
  readonly email: string;
  readonly role: ShopRole;
  readonly roleLabel: string;
  readonly isOwner: boolean;
  readonly invitedByUserId: string | null;
  readonly joinedAt: string;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED';

export interface TeamInvitation {
  readonly id: string;
  readonly email: string;
  readonly role: InvitableShopRole;
  readonly roleLabel: string;
  readonly status: InvitationStatus;
  readonly expiresAt: string;
  readonly expired: boolean;
  readonly invitedByUserId: string;
  readonly createdAt: string;
}

export interface TeamView {
  readonly shopId: string;
  readonly myRole: ShopRole;
  readonly limit: number;
  readonly members: readonly TeamMember[];
  readonly invitations: readonly TeamInvitation[];
}

export interface PublicInvitation {
  readonly shopName: string;
  readonly shopSlug: string;
  readonly email: string;
  readonly role: InvitableShopRole;
  readonly roleLabel: string;
  readonly expiresAt: string;
  readonly status: InvitationStatus;
  readonly accountExists: boolean;
}

export interface AcceptInvitationResponse {
  readonly shopId: string;
  readonly shopName: string;
  readonly role: InvitableShopRole;
  readonly user: AuthUser;
}

export interface BrandProductStats {
  readonly total: number;
  readonly published: number;
  readonly draft: number;
  readonly archived: number;
  readonly hidden: number;
}

export interface BrandOrderStats {
  readonly total: number;
  readonly paid: number;
  readonly gmvMinor: number;
  readonly lastOrderAt: string | null;
}

/** Brand 360 (этап 3.2, ADM-05): полный контекст бренда для staff. */
export interface Brand360 {
  readonly shop: Shop;
  readonly owner: { readonly userId: string; readonly email: string | null };
  readonly application: BrandApplication | null;
  readonly onboarding: OnboardingChecklist | null;
  readonly products: BrandProductStats;
  readonly orders: BrandOrderStats;
  readonly decisions: readonly ShopModerationEvent[];
  readonly notes: readonly BrandNote[];
}

/** Состояние проверки карточки (этапы 2.2–2.3): автопроверка и ручная очередь модерации. */
export type ProductReviewState = 'NONE' | 'AUTO_REVIEW' | 'PENDING' | 'IN_REVIEW' | 'CHANGES_REQUESTED';

export type ProductModerationAction =
  | 'HIDE'
  | 'RESTORE'
  | 'TAKE'
  | 'APPROVE'
  | 'REQUEST_CHANGES'
  | 'ESCALATE';

export interface ProductModerationInput {
  readonly internalReason?: string;
  readonly publicMessage?: string;
}

/** Причины по полям карточки: поле → коды словаря `ModerationReason`. */
export type ModerationFieldReasons = Readonly<Record<string, readonly string[]>>;

/** Замечание автопроверки карточки (этап 2.2) или решения модератора (этап 2.3). */
export interface QualityIssue {
  readonly code: string;
  readonly severity: 'BLOCKING' | 'WARNING';
  readonly field: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, string | number | readonly string[]>>;
}

export interface ProductModerationEvent {
  readonly id: string;
  readonly productId: string;
  readonly action: ProductModerationAction;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  /** Код причины из словаря (этап 2.3). */
  readonly decisionCode?: string | null;
  readonly fieldReasons?: ModerationFieldReasons;
  readonly scope?: string;
  readonly policyVersion?: string | null;
  readonly actorUserId: string;
  readonly createdAt: string;
}

/** Ответ подачи карточки на проверку (этапы 2.2–2.3). */
export interface ReviewResult {
  readonly reviewState: ProductReviewState;
  readonly qualityScore: number;
  readonly issues: readonly QualityIssue[];
}

/** Риск листинга в очереди модерации: `HIGH` — риск-категория, `NEW_SHOP` — новый бренд. */
export type ModerationRisk = 'HIGH' | 'NEW_SHOP' | 'LOW';

export interface ModerationQueueItem extends AdminProductItem {
  readonly risk: ModerationRisk;
}

export interface ModerationQueueQuery {
  readonly state?: 'PENDING' | 'IN_REVIEW';
  readonly risk?: ModerationRisk;
  /** Товары, поданные не позже чем N дней назад. */
  readonly age?: number;
  readonly shopId?: string;
}

/** Причина модерации из словаря: код, подпись и поле карточки. */
export interface ModerationReason {
  readonly code: string;
  readonly label: string;
  readonly field: string | null;
}

export interface ModerationDecisionInput {
  readonly decisionCode?: string;
  readonly fieldReasons?: ModerationFieldReasons;
  readonly internalReason?: string;
  readonly publicMessage?: string;
}

/** Бренд товара в админском списке: поля для подписи и ссылки. */
export interface AdminProductShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface AdminProductItem {
  readonly product: SellerProduct;
  readonly shop: AdminProductShop;
}

export interface AdminProductReview extends AdminProductItem {
  readonly events: readonly ProductModerationEvent[];
}

export interface Category {
  readonly id: string;
  readonly parentId: string | null;
  readonly slug: string;
  readonly name: string;
  readonly path: string;
  readonly depth: number;
  readonly position: number;
  /** Видимость на витрине: скрытая категория убирает из меню и себя, и поддерево. */
  readonly isActive: boolean;
  /** Тексты страницы категории (`PUB-03`), заполняются админкой. */
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly heroText: string | null;
  readonly children: readonly Category[];
}

/** Категория в админке (этап 4 «Демо v2»): дерево и число товаров в каждой категории. */
export interface AdminCategory extends Category {
  readonly productCount: number;
  readonly children: readonly AdminCategory[];
}

export interface CreateCategoryInput {
  readonly name: string;
  /** Необязателен: без него сервер строит адрес из `name`. */
  readonly slug?: string;
  /** `null` или отсутствие — корневая категория. */
  readonly parentId?: string | null;
  readonly position?: number;
  /** `false` — раздел скрыт на витрине вместе с поддеревом. */
  readonly isActive?: boolean;
  readonly seoTitle?: string | null;
  readonly seoDescription?: string | null;
  readonly heroText?: string | null;
}

/** `PATCH /admin/categories/:id`: `slug` не меняется. */
export interface UpdateCategoryInput {
  readonly name?: string;
  /** `null` — перенос в корень. */
  readonly parentId?: string | null;
  readonly position?: number;
  readonly isActive?: boolean;
  readonly seoTitle?: string | null;
  readonly seoDescription?: string | null;
  readonly heroText?: string | null;
}

export type AttributeValueType =
  | 'SELECT'
  | 'MULTISELECT'
  | 'NUMBER'
  | 'TEXT'
  | 'BOOL'
  | 'DIMENSIONS';

/** Способ наличия товара (этап 2.1): совпадает с `catalog.AvailabilityMode`. */
export type AvailabilityMode =
  | 'IN_STOCK'
  | 'MADE_TO_ORDER'
  | 'PREORDER'
  | 'ONE_OF_A_KIND'
  | 'LIMITED_EDITION';

/** Наличие и сроки, рассчитанные сервером (PDP-05, этап 2.1). */
export interface ProductAvailability {
  readonly mode: AvailabilityMode;
  readonly canBuyNow: boolean;
  /** Дата отправки: предзаказ или максимум срока изготовления (ISO). */
  readonly shipDate: string | null;
  /** Остаток в штуках; `null` — безлимит (изготовление на заказ). */
  readonly stockLeft: number | null;
  /** Осталось экземпляров тиража; `null` — режим не пронумерован. */
  readonly editionLeft: number | null;
  readonly label: string;
  readonly badge: string | null;
}

/** Габариты `DIMENSIONS`: единица измерения живёт в определении (`unit`). */
export interface AttributeDimensions {
  readonly length: number;
  readonly width: number;
  readonly height: number;
}

/** Значение характеристики в форме API: форма зависит от типа определения. */
export type AttributeValue = string | readonly string[] | number | boolean | AttributeDimensions;

/** Значения характеристик товара: код определения → значение. */
export type ProductAttributes = Readonly<Record<string, AttributeValue>>;

/** Характеристика карточки витрины: сервер уже разрешил наследование и значения. */
export interface ProductCardAttribute {
  readonly code: string;
  readonly name: string;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly value: AttributeValue;
}

export type ListingSort =
  | 'recommended'
  | 'new'
  | 'price_asc'
  | 'price_desc'
  | 'fast_shipping';

export interface ProductCategoryRef {
  readonly slug: string;
  readonly name: string;
}

export interface ProductListItem {
  readonly id: string;
  readonly shopId: string;
  readonly shopSlug: string;
  readonly shopName: string;
  readonly slug: string;
  readonly title: string;
  readonly priceFromMinor: number;
  readonly imageUrls: readonly string[];
  readonly publishedAt: string;
  readonly leadTimeDays: number | null;
  readonly tags: readonly string[];
  readonly category: ProductCategoryRef;
  /**
   * Режим наличия и сроки (этап 2.1): у поиска и рекомендаций полей нет,
   * поэтому плитка показывает бейдж только когда режим пришёл.
   */
  readonly availabilityMode?: AvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
  /** Метка «Выбор редакции» (`CAT-08`, этап 4.5): у поиска и рекомендаций поля нет. */
  readonly editorialLabel?: ProductEditorialBadge | null;
}

/** Метка «Выбор редакции» в плитке листинга (`CAT-08`, этап 4.5). */
export interface ProductEditorialBadge {
  /** Подборка, на которую ведёт метка; `null` — метка без ссылки. */
  readonly collectionSlug: string | null;
  readonly collectionTitle: string | null;
  readonly expiresAt: string;
}

export interface ProductPage {
  readonly items: readonly ProductListItem[];
  readonly nextCursor: string | null;
}

/** Опции характеристики со счётчиками: панель фильтров листинга (этап 4.2). */
export interface ListingAttributeFacet {
  readonly code: string;
  readonly name: string;
  readonly type: AttributeValueType;
  readonly options: readonly {
    readonly slug: string;
    readonly name: string;
    readonly count: number;
  }[];
}

/** Фасеты листинга (этап 4.2): подписи и города уже разрешены сервером. */
export interface ListingFacets {
  readonly categories: readonly {
    readonly slug: string;
    readonly name: string;
    readonly count: number;
  }[];
  readonly brands: readonly {
    readonly slug: string;
    readonly name: string;
    readonly city: string | null;
    readonly count: number;
  }[];
  readonly cities: readonly { readonly city: string; readonly count: number }[];
  readonly availability: readonly { readonly mode: AvailabilityMode; readonly count: number }[];
  readonly leadDays: readonly { readonly maxDays: number | null; readonly count: number }[];
  readonly attributes: readonly ListingAttributeFacet[];
}

/** Ответ `GET /api/listings` (этап 4.2): выдача, счётчик и фасеты одним запросом. */
export interface ListingPage {
  readonly items: readonly ProductListItem[];
  readonly nextCursor: string | null;
  readonly total: number;
  readonly facets: ListingFacets;
}

export interface ProductCardVariant {
  readonly id: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`; пусто — вариант без осей. */
  readonly axisValues: Readonly<Record<string, string>>;
  /** Артикул бренда (этап 2.4). */
  readonly sku: string | null;
  /** Фото варианта (этап 2.4): первым в галерее, `null` — своего фото нет. */
  readonly imageUrl: string | null;
  readonly priceMinor: number;
  readonly stockQty: number | null;
  readonly availableQty: number | null;
  readonly isDefault: boolean;
  readonly leadTimeDays: number | null;
}

/** Расчётная дата доставки (`PDP-06`, этап 4.3): диапазон дат и число дней от «сейчас». */
export interface DeliveryEstimate {
  readonly minDate: string;
  readonly maxDate: string;
  readonly minDays: number;
  readonly maxDays: number;
}

/** Юрлицо продавца из одобренной заявки бренда (`PDP-02`, этап 4.3). */
export interface SellerLegalInfo {
  readonly entityType: LegalEntityType;
  readonly registrationData: string;
  readonly country: string | null;
}

/** Публичные сведения о бренде в карточке (`PDP-02`, `PDP-10`, `BRD-12`, этап 4.3). */
export interface BrandPublicInfo {
  /** Значок «Бренд проверен ARTIMA»: KYC/KYB пройден. */
  readonly verified: boolean;
  readonly country: string | null;
  readonly seller: SellerLegalInfo | null;
}

/** Метка редакции на PDP (`PDP-22`, этап 4.3; `CAT-08`, этап 4.5). */
export interface ProductEditorialLabel {
  /** `null` — товара нет в опубликованных подборках. */
  readonly collection: { readonly slug: string; readonly title: string } | null;
  /** Активная метка «Выбор редакции»: срок и подборка, куда она ведёт. */
  readonly selection: {
    readonly expiresAt: string;
    readonly collection: { readonly slug: string; readonly title: string } | null;
  } | null;
}

/** Типы блоков Brand Space (этап 4.4, `STU-04`): один блок каждого типа на бренд. */
export type ShopBlockType =
  | 'COVER'
  | 'LOGO'
  | 'STORY'
  | 'PROCESS'
  | 'TEAM'
  | 'WORKSHOP'
  | 'MATERIALS'
  | 'LINKS'
  | 'LOOKBOOK';

/** Внешняя ссылка блока `LINKS` (`BRD-07`): на витрине помечается как внешняя. */
export interface ShopBlockLink {
  readonly url: string;
  readonly label: string;
}

/** Доп. данные блока: цвета обложки, ссылки, alt-тексты медиа по порядку. */
export interface ShopBlockContent {
  readonly textColor?: string;
  readonly overlayColor?: string;
  readonly links?: readonly ShopBlockLink[];
  readonly alts?: readonly string[];
}

/** Медиа блока с публичными адресами (этап 4.4). */
export interface ShopBlockMedia {
  readonly id: string;
  readonly url: string;
  readonly card: string;
  readonly thumb: string;
}

/** Блок Brand Space для витрины, превью и редактора (этап 4.4). */
export interface ShopBlockView {
  readonly id: string;
  readonly type: ShopBlockType;
  readonly position: number;
  readonly title: string | null;
  readonly body: string | null;
  readonly media: readonly ShopBlockMedia[];
  readonly content: ShopBlockContent | null;
  readonly isPublished: boolean;
}

/** Блок в теле сохранения: порядок задаёт индекс массива. */
export interface ShopBlockInput {
  readonly type: ShopBlockType;
  readonly title: string | null;
  readonly body: string | null;
  readonly mediaIds: readonly string[];
  readonly content: ShopBlockContent | null;
}

/** Существенные поля Brand Space, которые идут на модерацию (`STF-10`). */
export type ShopRevisionKind = 'NAME' | 'LOGO' | 'LEGAL';
export type ShopRevisionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** Правка на модерацию: название, лого или юрлицо (этап 4.4). */
export interface ShopBlockRevision {
  readonly id: string;
  readonly shopId: string;
  readonly blockId: string | null;
  readonly kind: ShopRevisionKind;
  readonly payload: {
    readonly name?: string;
    readonly logoMediaId?: string;
  };
  readonly status: ShopRevisionStatus;
  readonly reason: string | null;
  readonly reviewedByUserId: string | null;
  readonly reviewedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Предупреждение доступности Brand Space (`STU-05`): не блокирует публикацию. */
export interface SpaceWarning {
  readonly code: 'CONTRAST_TOO_LOW' | 'MISSING_ALT';
  readonly blockType: ShopBlockType;
  readonly message: string;
  readonly ratio?: number;
  readonly required?: number;
}

/** `GET /api/brands/:slug`: витрина бренда с опубликованными блоками (этап 4.4). */
export interface BrandSpaceView extends PublicShop {
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
}

/** `GET /api/brands/:slug/about`: блоки «О бренде и процессе» (`PUB-10`). */
export interface BrandAboutView {
  readonly shop: PublicShop;
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
}

/** Условия бренда (`PUB-11`, `BRD-06`): доставка, возврат, производство, юрлицо. */
export interface BrandTerms {
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
  readonly returnPolicy: string | null;
  readonly productionTerms: string | null;
  readonly productionInfo: string | null;
  readonly legal: SellerLegalInfo | null;
}

/** `GET /api/brands/:slug/terms`: условия бренда и продавец. */
export interface BrandTermsView {
  readonly shop: PublicShop;
  readonly brand: BrandPublicInfo;
  readonly terms: BrandTerms;
}

/** `GET/PUT /api/studio/space`: состояние редактора Brand Space (этап 4.4). */
export interface SpaceEditorView {
  readonly shop: Shop;
  readonly blocks: readonly ShopBlockView[];
  readonly revisions: readonly ShopBlockRevision[];
  readonly warnings: readonly SpaceWarning[];
}

/** `GET /api/studio/space/preview`: все блоки, включая черновики. */
export interface SpacePreviewView {
  readonly shop: Shop;
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
  readonly warnings: readonly SpaceWarning[];
}

/** `PUT /api/studio/space`: блоки и необязательные существенные поля. */
export interface SaveSpaceInput {
  readonly blocks: readonly ShopBlockInput[];
  readonly name?: string;
  readonly logoMediaId?: string;
  readonly acceptContrastWarning?: boolean;
}

export interface ProductCard {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly imageUrls: readonly string[];
  readonly priceFromMinor: number;
  readonly leadTimeDays: number | null;
  readonly publishedAt: string | null;
  readonly category: { readonly slug: string; readonly name: string; readonly path: string };
  /** Характеристики с подписями и единицами: порядок задаёт словарь категории. */
  readonly attributes: readonly ProductCardAttribute[];
  /** Наличие и сроки: подпись и бейдж уже рассчитаны сервером (этап 2.1). */
  readonly availability: ProductAvailability;
  /** Доставка (`PDP-06`, `PDP-07`, этап 4.3): стоимость из профиля бренда и диапазон дат. */
  readonly delivery: {
    readonly shippingPriceMinor: number;
    readonly pickupAvailable: boolean;
    readonly estimate: DeliveryEstimate;
  };
  /** Условия возврата (`PDP-08`, этап 4.3). */
  readonly returns: { readonly policy: string | null };
  /** Бренд и продавец (`PDP-02`, `PDP-10`, `BRD-12`, этап 4.3). */
  readonly brand: BrandPublicInfo;
  /** Пометка о налогах (`PDP-04`, этап 4.3): гипотеза до решения `D-01`. */
  readonly taxNote: string;
  readonly shop: {
    readonly slug: string;
    readonly name: string;
    readonly city: string | null;
    readonly logoUrl: string | null;
    /** Условия возврата и производства бренда: показываются до оплаты (этап 5). */
    readonly returnPolicy: string | null;
    readonly productionTerms: string | null;
    /** Как устроено производство бренда (`PDP-10`, этап 4.3). */
    readonly productionInfo: string | null;
    readonly shippingPriceMinor: number;
    readonly pickupAvailable: boolean;
    /** Статус отпуска бренда (`BRD-13`, этап 3.6): `null` — не в отпуске. */
    readonly vacation: PublicVacation | null;
    /** Принимает ли бренд заказы: `false` — отпуск `HIDE_BUY` или запрошено закрытие. */
    readonly acceptingOrders: boolean;
  };
  readonly variants: readonly ProductCardVariant[];
}

export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

/** `details` ошибки `410 PRODUCT_GONE` (этап 2.5, `SYS-02`). */
export interface ProductGoneDetails {
  readonly productId: string;
  readonly reason: 'ARCHIVED' | 'UNAVAILABLE';
  /** Ссылка на архивную страницу: только у архивного товара с витрины. */
  readonly archiveUrl?: string;
  readonly shop?: { readonly slug: string; readonly name: string };
}

/** Архивная страница (`PUB-30`, этап 2.5): проданный или снятый с продажи товар. */
export interface ArchiveCard {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly imageUrls: readonly string[];
  readonly priceFromMinor: number;
  readonly sold: boolean;
  readonly archivePath: string;
  readonly category: { readonly slug: string; readonly name: string };
  /** Бренд: только активный и не скрытый, иначе `null`. */
  readonly shop: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly logoUrl: string | null;
  } | null;
}

export interface SellerVariant {
  readonly id: string;
  readonly productId: string;
  readonly shopId: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`; пусто — вариант без осей. */
  readonly axisValues: Readonly<Record<string, string>>;
  /** Артикул бренда (этап 2.4): уникален в пределах бренда. */
  readonly sku: string | null;
  /** Фото варианта (этап 2.4): файл `media` из галереи товара. */
  readonly imageMediaId: string | null;
  /** URL фото варианта (этап 2.4). */
  readonly imageUrl: string | null;
  readonly priceMinor: number;
  readonly stockQty: number | null;
  readonly reservedQty: number;
  readonly version: number;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly leadTimeDays: number | null;
}

export interface SellerProduct {
  readonly id: string;
  readonly shopId: string;
  readonly categoryId: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  /** Значения характеристик в форме API (этап 1.2): код определения → значение. */
  readonly attributes: ProductAttributes;
  /** Полные URL галереи: сначала файлы `media`, затем внешние ссылки. */
  readonly imageUrls: readonly string[];
  /** Загруженные файлы в порядке галереи (внешние ссылки не входят). */
  readonly imageMediaIds: readonly string[];
  readonly status: ProductStatus;
  readonly isHidden: boolean;
  /** Скрыт модератором: вернуть товар может только модератор. */
  readonly moderationHiddenAt: string | null;
  /** Публичное сообщение модератора, его видит бренд в кабинете. */
  readonly moderationNote: string | null;
  readonly publishedAt: string | null;
  readonly priceFromMinor: number;
  readonly leadTimeDays: number | null;
  /** Режим наличия и сроки (этап 2.1): заполняет бренд. */
  readonly availabilityMode: AvailabilityMode;
  readonly productionDaysMin: number | null;
  readonly productionDaysMax: number | null;
  readonly preorderShipDate: string | null;
  readonly editionSize: number | null;
  readonly editionNumber: number | null;
  /** Отложенная публикация черновика (этап 7): дата или `null`. */
  readonly scheduledPublishAt: string | null;
  readonly salesCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly variants: readonly SellerVariant[];
  /** Проверка карточки (этапы 2.2–2.3): состояние, оценка 0–100, замечания и срок решения. */
  readonly reviewState?: ProductReviewState;
  readonly qualityScore?: number | null;
  readonly qualityIssues?: readonly QualityIssue[];
  readonly submittedAt?: string | null;
  readonly reviewDeadlineAt?: string | null;
  /** Причины модератора по полям последнего решения: экран «Требует исправлений». */
  readonly moderationFieldReasons?: ModerationFieldReasons;
}

export interface CreateProductInput {
  readonly categoryId: string;
  /** Необязателен: без него сервер строит адрес товара из `title`. */
  readonly slug?: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly imageUrls: readonly string[];
  /** Загруженные через `media` файлы: идут в галерее перед внешними ссылками. */
  readonly imageMediaIds?: readonly string[];
  readonly leadTimeDays: number | null;
  /** Наличие и сроки (этап 2.1): без поля — «в наличии». */
  readonly availabilityMode?: AvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
  /** ISO-8601: дата отправки предзаказа. */
  readonly preorderShipDate?: string | null;
  readonly editionSize?: number | null;
  readonly editionNumber?: number | null;
  /** Характеристики: ключ — код определения категории, форма зависит от типа. */
  readonly attributes?: ProductAttributes;
  readonly variants: ReadonlyArray<{
    readonly title: string;
    readonly priceMinor: number;
    readonly stockQty: number | null;
    readonly attributes?: Readonly<Record<string, string>>;
    /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`. */
    readonly axisValues?: Readonly<Record<string, string>>;
    /** SKU бренда (этап 2.4): `null` — не задан. */
    readonly sku?: string | null;
    /** Фото варианта (этап 2.4): файл `media` из галереи товара. */
    readonly imageMediaId?: string | null;
    readonly isDefault?: boolean;
    readonly leadTimeDays?: number | null;
  }>;
}

export interface UpdateProductVariantInput {
  readonly id?: string;
  readonly title: string;
  readonly priceMinor: number;
  readonly stockQty?: number | null;
  readonly attributes?: Readonly<Record<string, string>>;
  /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`. */
  readonly axisValues?: Readonly<Record<string, string>>;
  /** SKU бренда (этап 2.4): `null` — не задан. */
  readonly sku?: string | null;
  /** Фото варианта (этап 2.4): файл `media` из галереи товара. */
  readonly imageMediaId?: string | null;
  readonly isDefault?: boolean;
  readonly leadTimeDays?: number | null;
}

export interface UpdateProductInput {
  readonly categoryId?: string;
  readonly title?: string;
  readonly description?: string;
  readonly materials?: readonly string[];
  readonly tags?: readonly string[];
  /**
   * Галерея: переданное поле заменяет свою часть (файлы `media` → внешние ссылки).
   * Редактор всегда шлёт оба массива, чтобы не потерять привязки.
   */
  readonly imageUrls?: readonly string[];
  readonly imageMediaIds?: readonly string[];
  readonly leadTimeDays?: number | null;
  /** Наличие и сроки (этап 2.1): `undefined` — не меняем. */
  readonly availabilityMode?: AvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
  readonly preorderShipDate?: string | null;
  readonly editionSize?: number | null;
  readonly editionNumber?: number | null;
  /** Полная замена значений характеристик: `{}` очищает, отсутствие поля — не меняет. */
  readonly attributes?: ProductAttributes;
  readonly variants?: readonly UpdateProductVariantInput[];
}

export interface CreateShopInput {
  readonly name: string;
  /** Необязателен: без него сервер строит адрес бренда из `name`. */
  readonly slug?: string;
  readonly description?: string | null;
  readonly city?: string | null;
  readonly logoUrl?: string | null;
  readonly contactPhone?: string | null;
  readonly pickupAddress?: string | null;
  readonly shippingPriceMinor?: number;
  readonly pickupAvailable?: boolean;
}

/** `PATCH /shops/me`: любое подмножество полей, включая пространство бренда. */
export interface UpdateShopInput {
  readonly name?: string;
  readonly description?: string | null;
  readonly story?: string | null;
  readonly specialization?: string | null;
  readonly productionInfo?: string | null;
  readonly productionTerms?: string | null;
  readonly websiteUrl?: string | null;
  readonly coverUrl?: string | null;
  /** Новый файл логотипа/обложки: `logoUrl`/`coverUrl` API берёт из `media`. */
  readonly logoMediaId?: string;
  readonly coverMediaId?: string;
  readonly socialLinks?: readonly string[];
  readonly city?: string | null;
  readonly logoUrl?: string | null;
  readonly contactPhone?: string | null;
  readonly pickupAddress?: string | null;
  readonly returnPolicy?: string | null;
  readonly shippingPriceMinor?: number;
  readonly pickupAvailable?: boolean;
}

export type CollectionStatus = 'DRAFT' | 'PUBLISHED';

/** Публичная сводка подборки для списка `/selects` (этап 7 «Демо v1»; этап 4.5). */
export interface CollectionSummary {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly isSponsored: boolean;
  readonly position: number;
  readonly publishedAt: string | null;
  /** Автор-куратор подборки (`PUB-16`). */
  readonly curatorName: string | null;
  /** Обложка подборки (`PUB-15`): фото первого видимого товара. */
  readonly coverUrl: string | null;
  readonly itemCount: number;
}

/** Опубликованная подборка с товарами: только видимые позиции. */
export interface CollectionDetail extends CollectionSummary {
  readonly items: readonly ProductListItem[];
}

/** Подборка в админке: все статусы, id состава и превью видимых товаров. */
export interface AdminCollection {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly status: CollectionStatus;
  readonly isSponsored: boolean;
  readonly position: number;
  readonly publishedAt: string | null;
  readonly curatorName: string | null;
  readonly itemIds: readonly string[];
  readonly items: readonly ProductListItem[];
}

/** Персональная подборка покупателя (этап 3 «Кабинеты v1»): `preview` — до 4 видимых. */
export interface UserCollectionSummary {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly itemCount: number;
  readonly preview: readonly ProductListItem[];
  /** Заполняется при запросе списка с `?product=<id>` — товар уже в коллекции. */
  readonly hasProduct?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Карточка персональной подборки: видимые товары в порядке коллекции. */
export interface UserCollectionView {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly items: readonly ProductListItem[];
  readonly itemCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateCollectionInput {
  /** Необязателен: без него сервер строит адрес подборки из `title`. */
  readonly slug?: string;
  readonly title: string;
  readonly description?: string;
  readonly isSponsored?: boolean;
  readonly position?: number;
  readonly curatorName?: string | null;
}

export interface UpdateCollectionInput {
  readonly title?: string;
  readonly description?: string;
  readonly isSponsored?: boolean;
  readonly position?: number;
  readonly curatorName?: string | null;
}

/** Объект метки «Выбор редакции» (`CAT-08`, `ADM-26`, этап 4.5). */
export type EditorialSelectionTarget = 'PRODUCT' | 'BRAND';

/** Статус метки: активная, снята по сроку (`D-17`) или отозвана редактором. */
export type EditorialSelectionStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

/** Метка «Выбор редакции» в админке (`ADM-26`). */
export interface AdminSelection {
  readonly id: string;
  readonly targetType: EditorialSelectionTarget;
  readonly targetId: string;
  /** Название объекта; `null` — объект недоступен на витрине. */
  readonly targetTitle: string | null;
  readonly collection: {
    readonly id: string;
    readonly slug: string;
    readonly title: string;
  } | null;
  readonly status: EditorialSelectionStatus;
  readonly expiresAt: string;
  readonly createdByUserId: string;
  readonly revokedAt: string | null;
  readonly createdAt: string;
}

export interface CreateSelectionInput {
  readonly targetType: EditorialSelectionTarget;
  readonly targetId: string;
  readonly collectionId?: string | null;
  /** Без срока сервер берёт `EDITORIAL_SELECTION_TTL_DAYS` (`D-17`). */
  readonly expiresAt?: string;
}

export interface UpdateSelectionInput {
  readonly expiresAt?: string;
  readonly collectionId?: string | null;
}

/** Товар мини-витрины бренда (`PUB-07`, `PUB-14`, этап 4.5). */
export interface BrandShowcaseProduct {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly priceFromMinor: number;
  readonly imageUrl: string | null;
}

/** Карточка директории брендов (`PUB-07`, `CAT-15`, этап 4.5). */
export interface BrandDirectoryItem {
  readonly shop: PublicShop;
  readonly verified: boolean;
  readonly categories: readonly ProductCategoryRef[];
  readonly showcase: readonly BrandShowcaseProduct[];
  readonly isNew: boolean;
  readonly approvedAt: string | null;
}

/** Ответ `GET /api/brands`: A–Z, фильтры и фасеты директории. */
export interface BrandDirectoryResponse {
  readonly items: readonly BrandDirectoryItem[];
  readonly total: number;
  readonly facets: {
    readonly cities: readonly { readonly city: string; readonly count: number }[];
    readonly categories: readonly {
      readonly slug: string;
      readonly name: string;
      readonly count: number;
    }[];
  };
}

/** Ответ `GET /api/new-brands` (`PUB-14`): бренды, допущенные за 90 дней. */
export interface NewBrandsResponse {
  readonly items: readonly BrandDirectoryItem[];
}

/** Место витрины (`ADM-27`, этап 4.6): главная или страница категории. */
export type StorefrontPlace = 'HOME' | 'CATEGORY';

/** Источник слота: редакция, продвижение (`D-14` — не создаётся) или авто-фолбэк. */
export type StorefrontSlotSource = 'EDITORIAL' | 'PROMO' | 'AUTO';

/** Объект слота витрины: подборка, товар, бренд или категория. */
export type StorefrontSlotTarget = 'COLLECTION' | 'PRODUCT' | 'BRAND' | 'CATEGORY';

/** Объект слота в публичной выдаче `GET /api/home`: скрытые объекты выпадают. */
export type HomeSlotTarget =
  | { readonly type: 'COLLECTION'; readonly collection: CollectionSummary }
  | { readonly type: 'PRODUCT'; readonly product: ProductListItem }
  | { readonly type: 'BRAND'; readonly brand: PublicShop }
  | {
      readonly type: 'CATEGORY';
      readonly category: { readonly slug: string; readonly name: string };
    };

/** Слот главной (`PUB-01`, этап 4.6): порядок задаёт `position`. */
export interface HomeSlot {
  readonly id: string;
  readonly position: number;
  readonly source: StorefrontSlotSource;
  readonly title: string | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly target: HomeSlotTarget;
}

/** Ответ `GET /api/home`: слоты редакции и фолбэк, когда слотов нет. */
export interface HomeView {
  readonly slots: readonly HomeSlot[];
  readonly fallback: {
    readonly newProducts: readonly ProductListItem[];
    readonly newBrands: readonly BrandDirectoryItem[];
    readonly collections: readonly CollectionSummary[];
  };
}

/** Слот в админке (`ADM-27`): объект, период и признак активности. */
export interface AdminStorefrontSlot {
  readonly id: string;
  readonly position: number;
  readonly source: StorefrontSlotSource;
  readonly targetType: StorefrontSlotTarget;
  readonly targetId: string;
  /** Название объекта; `null` — объект недоступен на витрине. */
  readonly targetTitle: string | null;
  readonly title: string | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
}

/** Ответ `GET/PUT /api/admin/storefronts/:place`. */
export interface AdminStorefront {
  readonly place: StorefrontPlace;
  readonly categorySlug: string | null;
  readonly slots: readonly AdminStorefrontSlot[];
}

/** Слот в теле `PUT /api/admin/storefronts/:place`: порядок массива = порядок блоков. */
export interface StorefrontSlotInput {
  readonly source?: StorefrontSlotSource;
  readonly targetType: StorefrontSlotTarget;
  readonly targetId: string;
  readonly title?: string | null;
  readonly startsAt?: string | null;
  readonly endsAt?: string | null;
}

/** Ответ `GET /api/me/follows`: бренды подписки и их новинки (этап 8 «Демо v1»). */
export interface FollowsView {
  readonly shops: readonly PublicShop[];
  readonly newProducts: readonly ProductListItem[];
}

export type ReviewStatus = 'VISIBLE' | 'HIDDEN';

/** Публичный отзыв товара: без автора-аккаунта и заказа (этап 9 «Демо v1»). */
/** Ответ бренда на отзыв (этап 8 «Кабинеты v1»). */
export interface ReviewReply {
  readonly text: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Review {
  readonly id: string;
  readonly authorName: string;
  readonly rating: number;
  readonly text: string | null;
  /** Ответ бренда: только у видимых отзывов, у гостя тоже есть. */
  readonly sellerReply: ReviewReply | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Свой отзыв: дополнительно статус, чтобы автор видел скрытие. */
export interface OwnReview extends Review {
  readonly status: ReviewStatus;
}

export interface ReviewList {
  readonly items: readonly Review[];
  readonly count: number;
  readonly average: number | null;
}

export interface ReviewEligibility {
  readonly canReview: boolean;
  readonly review: OwnReview | null;
}

/** Отзыв в кабинете бренда (этап 8): статус и уже опубликованный ответ. */
export interface SellerReview {
  readonly id: string;
  readonly productId: string;
  readonly productTitle: string | null;
  readonly rating: number;
  readonly text: string | null;
  readonly status: ReviewStatus;
  readonly authorName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly reply: ReviewReply | null;
}

export interface SellerReviewList {
  readonly items: readonly SellerReview[];
  readonly nextCursor: string | null;
}

export interface ReplyToReviewInput {
  readonly text: string;
}

/** Патч массовой операции с товарами (этап 6 «Кабинеты v1»). */
export interface BulkProductPatch {
  readonly isHidden?: boolean;
  readonly leadTimeDays?: number | null;
  readonly categoryId?: string;
}

export interface BulkProductsInput {
  readonly productIds: readonly string[];
  readonly patch?: BulkProductPatch;
  readonly action?: 'publish' | 'unpublish' | 'archive';
}

/** Итог массовой операции: обновлённые id и отказы с кодом ошибки. */
export interface BulkProductResult {
  readonly updated: readonly string[];
  readonly failed: readonly { readonly productId: string; readonly code: string }[];
}

/** Тип события ленты уведомлений (этап 4 «Кабинеты v1»). */
export type NotificationType = 'newProduct' | 'orderStatus' | 'backInStock' | 'newOrder';

export interface NotificationItem {
  readonly id: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly body?: string;
  readonly link: string;
  readonly createdAt: string;
}

export interface NotificationPreferences {
  readonly newProduct: boolean;
  readonly orderStatus: boolean;
  readonly backInStock: boolean;
  readonly newOrder: boolean;
}

/** Ответ `GET /api/me/notifications`: события, счётчик непрочитанных и настройки. */
export interface NotificationFeed {
  readonly items: readonly NotificationItem[];
  readonly unseenCount: number;
  readonly preferences: NotificationPreferences;
}

/** Ответ `PATCH /api/me/notifications/preferences`: настройки и отметка просмотра. */
export interface NotificationPreferencesView extends NotificationPreferences {
  readonly lastSeenAt: string | null;
}

export interface UpsertReviewInput {
  readonly rating: number;
  readonly text?: string | null;
}

export interface ReviewModerationInput {
  readonly internalReason: string;
  readonly publicMessage?: string;
}

/** Решение модератора по отзыву в списке админки (этап 3 «Демо v2»). */
export interface AdminReviewEvent {
  readonly action: 'HIDE' | 'RESTORE';
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  readonly actorUserId: string;
  readonly createdAt: string;
}

/**
 * Отзыв в списке модерации: названия товара и бренда приходят из публичных портов,
 * поэтому у скрытого/удалённого товара `productTitle` равен `null`.
 */
export interface AdminReviewItem {
  readonly id: string;
  readonly productId: string;
  readonly productTitle: string | null;
  readonly shopId: string;
  readonly shopName: string | null;
  readonly authorName: string;
  readonly rating: number;
  readonly text: string | null;
  readonly status: ReviewStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastEvent: AdminReviewEvent | null;
}

export interface AdminReviewList {
  readonly items: readonly AdminReviewItem[];
  readonly nextCursor: string | null;
}

export interface AdminReviewListQuery {
  readonly status?: ReviewStatus;
  readonly cursor?: string;
  readonly limit?: number;
}

/**
 * Отзыв в личном кабинете покупателя (этап 1 «Кабинеты v1»): у скрытого товара
 * `productTitle` и `productSlug` равны `null`, ссылка на карточку не строится.
 */
export interface OwnReviewListItem {
  readonly id: string;
  readonly productId: string;
  readonly productTitle: string | null;
  readonly productSlug: string | null;
  readonly shopId: string;
  readonly shopName: string | null;
  readonly shopSlug: string | null;
  readonly rating: number;
  readonly text: string | null;
  readonly status: ReviewStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Аккаунт в админском списке (этап 5 «Демо v2»). */
export interface AdminAccount {
  readonly id: string;
  readonly email: string;
  readonly status: AccountStatus;
  readonly roles: readonly Role[];
  readonly lastLoginAt: string | null;
  readonly createdAt: string;
}

/** Профиль в карточке покупателя; `null`, если профиль ещё не создавался. */
export interface AdminAccountProfile {
  readonly displayName: string | null;
  readonly phone: string | null;
  readonly avatarUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminAccountDetail extends AdminAccount {
  readonly profile: AdminAccountProfile | null;
}

export interface AdminAccountList {
  readonly items: readonly AdminAccount[];
  readonly nextCursor: string | null;
}

export interface AdminAccountListQuery {
  /** Подстрока email, регистронезависимо. */
  readonly q?: string;
  readonly status?: AccountStatus;
  readonly role?: Role;
  readonly cursor?: string;
  readonly limit?: number;
}

/**
 * Заказ в админском списке (этап 6 «Демо v2»): поля `Order` без позиций и истории
 * плюс подпись бренда. Детали карточки — полный `Order`.
 */
export type AdminOrderSummary = Pick<
  Order,
  | 'id'
  | 'number'
  | 'status'
  | 'totalMinor'
  | 'shopId'
  | 'buyerUserId'
  | 'buyerContacts'
  | 'createdAt'
  | 'paidAt'
  | 'shippedAt'
  | 'completedAt'
> & {
  readonly shopName: string | null;
  readonly shopSlug: string | null;
};

export interface AdminOrderList {
  readonly items: readonly AdminOrderSummary[];
  readonly nextCursor: string | null;
}

export interface AdminOrderListQuery {
  /** Подстрока номера заказа, регистронезависимо. */
  readonly q?: string;
  readonly status?: OrderStatus;
  readonly shopId?: string;
  readonly buyerUserId?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

export type BannerLevel = 'info' | 'warning' | 'critical';

/** Системный баннер витрины (этап 0.3 программы): показывается, пока период активен. */
export interface SystemBannerView {
  readonly text: string;
  readonly level: BannerLevel;
  readonly startsAt: string;
  readonly endsAt: string | null;
}

/** Окно обслуживания: изменяющие запросы в этот период получают `503`. */
export interface SystemMaintenanceView {
  readonly id: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly message: string;
}

/** `GET /api/system/status`: флаги, баннер, обслуживание, время сервера. */
export interface SystemStatus {
  readonly flags: Readonly<Record<string, boolean>>;
  readonly banner: SystemBannerView | null;
  readonly maintenance: SystemMaintenanceView | null;
  readonly serverTime: string;
}

/** Значение справочника на витрине: стабильный `slug` и число опубликованных товаров. */
export interface PublicTaxonomyOption {
  readonly slug: string;
  readonly value: string;
  readonly position: number;
  readonly productCount: number;
}

/** Определение характеристики из живого словаря (`GET /api/taxonomy`, этап 1.2). */
export interface PublicTaxonomyDefinition {
  readonly id: string;
  readonly categoryId: string;
  readonly code: string;
  readonly name: string;
  readonly help: string | null;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly isRequired: boolean;
  readonly isFilterable: boolean;
  readonly includeDescendants: boolean;
  readonly position: number;
  readonly options: readonly PublicTaxonomyOption[];
}

/** Дерево видимых категорий и активный словарь: редактор товара берёт отсюда подсказки. */
export interface PublicTaxonomy {
  readonly categories: readonly Category[];
  readonly definitions: readonly PublicTaxonomyDefinition[];
}

/** Значение справочника в админке: с числом товаров, которые его используют. */
export interface AdminAttributeOption {
  readonly id: string;
  readonly slug: string;
  readonly value: string;
  readonly synonyms: readonly string[];
  readonly position: number;
  readonly isActive: boolean;
  readonly usageCount: number;
}

/** Определение характеристики в админке (`ADM-29`): `code`/`type` неизменяемы. */
export interface AdminAttribute {
  readonly id: string;
  readonly categoryId: string;
  readonly code: string;
  readonly name: string;
  readonly help: string | null;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly isRequired: boolean;
  readonly isFilterable: boolean;
  readonly includeDescendants: boolean;
  readonly position: number;
  readonly isActive: boolean;
  readonly usageCount: number;
  readonly options: readonly AdminAttributeOption[];
}

/** Опция при создании определения: без `slug` он строится из `value` транслитом. */
export interface AttributeOptionDraft {
  readonly value: string;
  readonly slug?: string;
  readonly synonyms?: readonly string[];
  readonly position?: number;
}

export interface CreateAttributeInput {
  readonly categoryId: string;
  readonly code: string;
  readonly name: string;
  readonly help?: string | null;
  readonly type: AttributeValueType;
  /** Обязательна для `NUMBER` и `DIMENSIONS`, запрещена для остальных. */
  readonly unit?: string | null;
  readonly isRequired?: boolean;
  readonly isFilterable?: boolean;
  readonly includeDescendants?: boolean;
  readonly position?: number;
  readonly isActive?: boolean;
  readonly options?: readonly AttributeOptionDraft[];
}

/** Правка определения: `code`, `type` и `categoryId` не меняются. */
export interface UpdateAttributeInput {
  readonly name?: string;
  readonly help?: string | null;
  readonly unit?: string | null;
  readonly isRequired?: boolean;
  readonly isFilterable?: boolean;
  readonly includeDescendants?: boolean;
  readonly position?: number;
  readonly isActive?: boolean;
}

export interface CreateAttributeOptionInput {
  readonly value: string;
  readonly slug?: string;
  readonly synonyms?: readonly string[];
  readonly position?: number;
  readonly isActive?: boolean;
}

/** Правка значения справочника: `slug` не меняется — на него ссылаются фильтры. */
export interface UpdateAttributeOptionInput {
  readonly value?: string;
  readonly synonyms?: readonly string[];
  readonly position?: number;
  readonly isActive?: boolean;
}

