import { Injectable, Logger } from '@nestjs/common';
import { ShopsService } from '../../shops/index.js';
import { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import type {
  InteractionKind,
  RecommendationResult,
} from '../domain/recommendation.entity.js';
import { SearchRepository } from '../domain/search.repository.js';
import { toSearchItems } from './search-items.js';

/** §7.8 не задаёт `limit`: для главной достаточно 12 карточек. */
const RECOMMENDATIONS_LIMIT = 12;

/**
 * Персональные рекомендации (MVP §7.6) внутри модуля `search`.
 * Модель на запросе не вызывается: используется сохранённый вектор интересов.
 * Если истории или векторов нет — популярное с `degraded: true` (MVP §7.7).
 */
@Injectable()
export class RecommendationService {
  private readonly logger = new Logger(RecommendationService.name);

  constructor(
    private readonly search: SearchRepository,
    private readonly provider: EmbeddingProvider,
    private readonly shops: ShopsService,
  ) {}

  /** Сигнал «выстрелил и забыл»: ошибка записи не ломает карточку/корзину/оплату. */
  recordInteraction(
    userId: string,
    productId: string,
    kind: InteractionKind,
  ): Promise<void> {
    return this.recordInteractions(userId, [productId], kind);
  }

  async recordInteractions(
    userId: string,
    productIds: readonly string[],
    kind: InteractionKind,
  ): Promise<void> {
    const unique = [...new Set(productIds.filter((productId) => productId.length > 0))];
    if (unique.length === 0) {
      return;
    }

    try {
      await this.search.recordInteractions({ userId, productIds: unique, kind });
    } catch (error) {
      this.logger.warn(`сигнал ${kind} не записан: ${describe(error)}`);
    }
  }

  /** Текущий набор корзины: `cart` вызывает после изменения, ошибка не ломает корзину. */
  async replaceCartSignals(userId: string, productIds: readonly string[]): Promise<void> {
    try {
      await this.search.replaceCartSignals(userId, productIds);
    } catch (error) {
      this.logger.warn(`cart-сигнал не записан: ${describe(error)}`);
    }
  }

  /** Оплаченные товары больше не рекомендуем; ошибка не ломает оплату. */
  async markOrdered(userId: string, productIds: readonly string[]): Promise<void> {
    try {
      await this.search.markOrdered(userId, productIds);
    } catch (error) {
      this.logger.warn(`order-сигнал не записан: ${describe(error)}`);
    }
  }

  async getRecommendations(userId: string): Promise<RecommendationResult> {
    const shopIds = await this.shops.listActiveShopIds();
    if (shopIds.length === 0) {
      return { items: [], degraded: true };
    }

    try {
      const rows = await this.search.findTasteRecommendations({
        userId,
        model: this.provider.model,
        shopIds,
        limit: RECOMMENDATIONS_LIMIT,
      });
      const items = await toSearchItems(rows, this.shops);
      if (items.length > 0) {
        return { items, degraded: false };
      }
    } catch (error) {
      this.logger.warn(`вкусовая выдача недоступна, показываем популярное: ${describe(error)}`);
    }

    const popular = await this.search.findPopularRecommendations({
      userId,
      shopIds,
      limit: RECOMMENDATIONS_LIMIT,
    });
    return { items: await toSearchItems(popular, this.shops), degraded: true };
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}