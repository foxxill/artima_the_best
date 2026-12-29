import { Injectable } from '@nestjs/common';
import {
  BrandCatalogPort,
  type BrandCategoryRef,
  type BrandShowcaseProduct,
} from '../../../shared/kernel/catalog/brand-catalog.port.js';
import type { Shop } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { VerificationCaseRepository } from '../domain/verification.repository.js';

/** Окно «новых брендов» (`PUB-14`, `CAT-14`, этап 4.5): одобренные за 90 дней. */
export const NEW_BRANDS_WINDOW_DAYS = 90;
/** Сколько работ бренда показывать в мини-витрине (`PUB-07`, `PUB-14`). */
export const BRAND_SHOWCASE_LIMIT = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Карточка директории брендов (`PUB-07`): бренд, категории, мини-витрина работ. */
export interface BrandDirectoryItem {
  readonly shop: Shop;
  /** Значок «Бренд проверен ARTIMA» (`BRD-12`): KYC/KYB пройден. */
  readonly verified: boolean;
  readonly categories: readonly BrandCategoryRef[];
  readonly showcase: readonly BrandShowcaseProduct[];
  /** «Новый бренд»: допущен за последние 90 дней (`CAT-14`). */
  readonly isNew: boolean;
  readonly approvedAt: Date | null;
}

/** Фасеты директории: города и категории брендов (без собственного фильтра). */
export interface BrandDirectoryFacets {
  readonly cities: readonly { readonly city: string; readonly count: number }[];
  readonly categories: readonly {
    readonly slug: string;
    readonly name: string;
    readonly count: number;
  }[];
}

export interface BrandDirectoryView {
  readonly items: readonly BrandDirectoryItem[];
  readonly total: number;
  readonly facets: BrandDirectoryFacets;
}

/** Фильтры директории (`CAT-15`): категория, город, «новые», поиск по названию. */
export interface BrandDirectoryQuery {
  readonly category?: string;
  readonly city?: string;
  readonly newOnly?: boolean;
  readonly q?: string;
}

/** Бренд в секции поиска и подсказках (`AI-F21`, `AI-F02`, этап 5.1): без мини-витрины. */
export interface BrandSearchHit {
  readonly shopId: string;
  readonly slug: string;
  readonly name: string;
  readonly city: string | null;
  /** Значок «Бренд проверен ARTIMA» (`BRD-12`). */
  readonly verified: boolean;
  readonly isNew: boolean;
}

/**
 * Директория брендов (`PUB-07`, `CAT-15`) и «новые бренды» (`PUB-14`, `CAT-14`, этап 4.5):
 * A–Z, фильтры по категории и городу, мини-витрины работ. Категории и работы приходят
 * через kernel-порт `BrandCatalogPort` — `shops` не читает схему `catalog`.
 */
@Injectable()
export class BrandDirectoryService {
  constructor(
    private readonly shops: ShopRepository,
    private readonly catalog: BrandCatalogPort,
    private readonly verification: VerificationCaseRepository,
  ) {}

  async listDirectory(
    query: BrandDirectoryQuery,
    now: Date = new Date(),
  ): Promise<BrandDirectoryView> {
    const shops = await this.shops.findPublic();
    const items = await this.toItems(shops, now);
    const facets = buildFacets(items);

    const needle = query.q?.trim().toLowerCase() ?? '';
    const city = query.city?.trim().toLowerCase() ?? '';
    const filtered = items.filter((item) => {
      if (query.category && !item.categories.some((ref) => ref.slug === query.category)) {
        return false;
      }
      if (city.length > 0 && (item.shop.city ?? '').toLowerCase() !== city) {
        return false;
      }
      if (query.newOnly && !item.isNew) {
        return false;
      }
      if (needle.length > 0) {
        const haystack = [item.shop.name, item.shop.specialization ?? '', item.shop.city ?? '']
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(needle)) {
          return false;
        }
      }
      return true;
    });

    return { items: filtered, total: filtered.length, facets };
  }

  /** «Новые бренды» (`PUB-14`): допущенные за 90 дней, свежие — первыми. */
  async listNewBrands(now: Date = new Date()): Promise<BrandDirectoryItem[]> {
    const since = new Date(now.getTime() - NEW_BRANDS_WINDOW_DAYS * DAY_MS);
    const shops = await this.shops.findPublicApprovedSince(since);
    return this.toItems(shops, now);
  }

  /**
   * id новых брендов (одобрены за 90 дней) для квоты exploration в поиске
   * (`CAT-07`, `AI-F20`, этап 5.3): без мини-витрин и категорий — только идентификаторы.
   */
  async listNewBrandIds(now: Date = new Date()): Promise<string[]> {
    const since = new Date(now.getTime() - NEW_BRANDS_WINDOW_DAYS * DAY_MS);
    const shops = await this.shops.findPublicApprovedSince(since);
    return shops.map((shop) => shop.id);
  }

  /**
   * Бренды для секции поиска и подсказок (`AI-F21`, `AI-F02`, этап 5.1): совпадение
   * по названию — слово запроса внутри названия или название внутри запроса.
   * Мини-витрина не собирается — секции нужны только имя, город и значок проверки.
   */
  async searchBrands(
    query: string,
    limit: number,
    now: Date = new Date(),
  ): Promise<BrandSearchHit[]> {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0 || limit <= 0) {
      return [];
    }
    const tokens = needle.split(/\s+/).filter((token) => token.length >= 3);
    const shops = await this.shops.findPublic();
    const matched = shops
      .filter((shop) => {
        const name = shop.name.toLowerCase();
        if (name.length >= 3 && needle.includes(name)) {
          return true;
        }
        return tokens.some((token) => name.includes(token));
      })
      .slice(0, limit);
    if (matched.length === 0) {
      return [];
    }

    const verifiedIds = await this.verification.listVerifiedShopIds(matched.map((shop) => shop.id));
    const verified = new Set(verifiedIds);
    const newSince = now.getTime() - NEW_BRANDS_WINDOW_DAYS * DAY_MS;
    return matched.map((shop) => ({
      shopId: shop.id,
      slug: shop.slug,
      name: shop.name,
      city: shop.city,
      verified: verified.has(shop.id),
      isNew: shop.approvedAt !== null && shop.approvedAt.getTime() >= newSince,
    }));
  }

  private async toItems(
    shops: readonly Shop[],
    now: Date,
  ): Promise<BrandDirectoryItem[]> {
    if (shops.length === 0) {
      return [];
    }
    const ids = shops.map((shop) => shop.id);
    const [categories, showcase, verifiedIds] = await Promise.all([
      this.catalog.brandCategories(ids),
      this.catalog.brandShowcase(ids, BRAND_SHOWCASE_LIMIT),
      this.verification.listVerifiedShopIds(ids),
    ]);
    const verified = new Set(verifiedIds);
    const newSince = now.getTime() - NEW_BRANDS_WINDOW_DAYS * DAY_MS;

    return shops.map((shop) => ({
      shop,
      verified: verified.has(shop.id),
      categories: categories.get(shop.id) ?? [],
      showcase: showcase.get(shop.id) ?? [],
      isNew: shop.approvedAt !== null && shop.approvedAt.getTime() >= newSince,
      approvedAt: shop.approvedAt,
    }));
  }
}

/** Фасеты считаются по всем витринным брендам: фильтр не сужает соседние варианты. */
function buildFacets(items: readonly BrandDirectoryItem[]): BrandDirectoryFacets {
  const cities = new Map<string, number>();
  const categories = new Map<string, { name: string; count: number }>();
  for (const item of items) {
    const city = item.shop.city?.trim();
    if (city) {
      cities.set(city, (cities.get(city) ?? 0) + 1);
    }
    for (const ref of item.categories) {
      const current = categories.get(ref.slug);
      categories.set(ref.slug, { name: ref.name, count: (current?.count ?? 0) + 1 });
    }
  }
  return {
    cities: [...cities.entries()]
      .map(([city, count]) => ({ city, count }))
      .sort((left, right) => right.count - left.count || left.city.localeCompare(right.city)),
    categories: [...categories.entries()]
      .map(([slug, value]) => ({ slug, name: value.name, count: value.count }))
      .sort((left, right) => left.name.localeCompare(right.name)),
  };
}
