import { Injectable } from '@nestjs/common';
import {
  BrandCatalogPort,
  type BrandProductStats,
} from '../../../shared/kernel/catalog/brand-catalog.port.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { BrandOrdersPort, type BrandOrderStats } from '../../../shared/kernel/orders/brand-orders.port.js';
import { AuthService } from '../../identity/index.js';
import type { BrandApplicationView } from '../domain/application.entity.js';
import type { BrandNote } from '../domain/brand-note.entity.js';
import { BrandNoteRepository } from '../domain/brand-note.repository.js';
import type { OnboardingChecklist } from '../domain/onboarding-checklist.entity.js';
import { OnboardingChecklistRepository } from '../domain/onboarding-checklist.repository.js';
import type { Shop, ShopModerationEvent } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { BrandApplicationService } from './brand-application.service.js';
import type { BrandOwnerSummary } from './shop-moderation.service.js';

/**
 * Brand 360 (этап 3.2, `ADM-05`): полный контекст бренда для staff. Товары и заказы
 * приходят через kernel-порты — `shops` не читает чужие схемы. Финансы, здоровье и
 * команда появятся вместе с этапами 9, 10.3 и 3.4.
 */
export interface Brand360View {
  readonly shop: Shop;
  readonly owner: BrandOwnerSummary;
  readonly application: BrandApplicationView | null;
  readonly onboarding: OnboardingChecklist | null;
  readonly products: BrandProductStats;
  readonly orders: BrandOrderStats;
  readonly decisions: readonly ShopModerationEvent[];
  readonly notes: readonly BrandNote[];
}

@Injectable()
export class Brand360Service {
  constructor(
    private readonly shops: ShopRepository,
    private readonly applications: BrandApplicationService,
    private readonly onboarding: OnboardingChecklistRepository,
    private readonly notes: BrandNoteRepository,
    private readonly identity: AuthService,
    private readonly catalog: BrandCatalogPort,
    private readonly orders: BrandOrdersPort,
  ) {}

  async get(shopId: string): Promise<Brand360View> {
    const shop = await this.requireShop(shopId);
    const [application, onboarding, decisions, notes, products, orders, account] =
      await Promise.all([
        this.applications.getForShop(shopId),
        this.onboarding.findByShop(shopId),
        this.shops.listModerationEvents(shopId),
        this.notes.listByShop(shopId),
        this.catalog.productStats(shopId),
        this.orders.orderStats(shopId),
        this.identity.getAccount(shop.ownerUserId),
      ]);
    return {
      shop,
      owner: { userId: shop.ownerUserId, email: account?.email ?? null },
      application,
      onboarding,
      products,
      orders,
      decisions,
      notes,
    };
  }

  /** Внутренняя заметка staff (ADF-03): бренду не показывается. */
  async addNote(adminUserId: string, shopId: string, body: string): Promise<BrandNote> {
    await this.requireShop(shopId);
    return this.notes.create({ shopId, authorUserId: adminUserId, body });
  }

  private async requireShop(shopId: string): Promise<Shop> {
    const [shop] = await this.shops.findByIds([shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    return shop;
  }
}
