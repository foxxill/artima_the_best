import { Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { PlatformSettingsService } from '../../platform/index.js';
import { ShopsService } from '../../shops/index.js';
import { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import type {
  SearchFilters,
  SearchItem,
  SearchResult,
  SearchRow,
  SimilarResult,
} from '../domain/search-result.entity.js';
import { SearchRepository } from '../domain/search.repository.js';
import type { SearchQueryBody } from './dto/search.query.js';

/** Поиск не должен ждать столько же, сколько воркер: иначе UI «висит» (MVP §7.5). */
const QUERY_EMBEDDING_TIMEOUT_MS = 5_000;

export const SIMILAR_THRESHOLD_KEY = 'similar_threshold';
/** Подобрано на 9 демо-товарах: пары одного типа 0.6–0.77, разнотипные — 0.2–0.5. */
export const DEFAULT_SIMILAR_THRESHOLD = 0.55;

/**
 * Публичный API `search` (MVP §7.5): векторная выдача с деградацией до FTS и
 * «похожие» по сохранённому вектору. Модель в «похожих» не вызывается.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly search: SearchRepository,
    private readonly provider: EmbeddingProvider,
    private readonly shops: ShopsService,
    private readonly settings: PlatformSettingsService,
  ) {}

  async searchProducts(query: SearchQueryBody): Promise<SearchResult> {
    if (query.q.length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'Введите поисковый запрос', undefined, 400);
    }

    const shopIds = await this.shops.listActiveShopIds();
    if (shopIds.length === 0) {
      return { items: [], degraded: false };
    }

    const categoryPath =
      query.category === undefined ? undefined : await this.requireCategoryPath(query.category);
    const filters: SearchFilters = {
      shopIds,
      ...(categoryPath !== undefined ? { categoryPath } : {}),
      ...(query.minPriceMinor !== undefined ? { minPriceMinor: query.minPriceMinor } : {}),
      ...(query.maxPriceMinor !== undefined ? { maxPriceMinor: query.maxPriceMinor } : {}),
      inStock: query.inStock === 'true',
      limit: query.limit,
    };

    const vector = await this.embedQuery(query.q);
    const rows =
      vector === null
        ? await this.search.searchByText({ ...filters, query: query.q })
        : await this.search.searchByVector({ ...filters, vector, model: this.provider.model });

    return { items: await this.withShops(rows), degraded: vector === null };
  }

  async getSimilar(productId: string, limit: number): Promise<SimilarResult> {
    if (!(await this.search.productExists(productId))) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    const shopIds = await this.shops.listActiveShopIds();
    if (shopIds.length === 0) {
      return { items: [] };
    }

    const threshold = clamp(
      await this.settings.getNumber(SIMILAR_THRESHOLD_KEY, DEFAULT_SIMILAR_THRESHOLD),
      0,
      1,
    );
    const rows = await this.search.findSimilar({
      productId,
      model: this.provider.model,
      threshold,
      shopIds,
      inStock: true,
      limit,
    });

    return { items: await this.withShops(rows) };
  }

  /**
   * `null` — провайдер недоступен: вызывающий код обязан перейти на FTS.
   * Ошибку не пробрасываем: поиск без AI должен оставаться рабочим (MVP §7.5).
   */
  private async embedQuery(q: string): Promise<number[] | null> {
    try {
      const [vector] = await this.provider.embed([q], { timeoutMs: QUERY_EMBEDDING_TIMEOUT_MS });
      if (!vector || vector.length !== this.provider.dimensions) {
        throw new Error(
          `EMBEDDING_DIMENSION_MISMATCH: ожидалось ${this.provider.dimensions}, получено ${vector?.length ?? 0}`,
        );
      }
      return vector;
    } catch (error) {
      this.logger.warn(`вектор запроса недоступен, выдача по словам: ${describe(error)}`);
      return null;
    }
  }

  private async requireCategoryPath(slug: string): Promise<string> {
    const path = await this.search.findCategoryPath(slug);
    if (!path) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }
    return path;
  }

  /** Витринные мастерские — публичный API `shops`; гонку скрытия закрывает та же проверка. */
  private async withShops(rows: readonly SearchRow[]): Promise<SearchItem[]> {
    if (rows.length === 0) {
      return [];
    }

    const shops = await this.shops.getShopsByIds([...new Set(rows.map((row) => row.shopId))]);
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));

    const items: SearchItem[] = [];
    for (const row of rows) {
      const shop = shopsById.get(row.shopId);
      if (!shop || shop.status !== 'ACTIVE' || shop.isHidden) {
        continue;
      }
      items.push({
        id: row.productId,
        slug: row.slug,
        title: row.title,
        shopId: row.shopId,
        shopSlug: shop.slug,
        shopName: shop.name,
        priceFromMinor: row.priceFromMinor,
        imageUrls: row.imageUrls,
        publishedAt: row.publishedAt,
        score: row.score,
      });
    }
    return items;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
