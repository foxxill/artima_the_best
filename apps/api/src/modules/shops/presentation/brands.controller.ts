import { Controller, Get, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  BrandDirectoryService,
  type BrandDirectoryFacets,
  type BrandDirectoryItem,
} from '../application/brand-directory.service.js';
import type { BrandPublicInfo } from '../application/brand-public.service.js';
import {
  brandDirectoryQuerySchema,
  type BrandDirectoryQueryBody,
} from '../application/dto/brand-directory.dto.js';
import {
  SpaceService,
  type BrandTerms,
} from '../application/space.service.js';
import type { ShopBlockView } from '../domain/space.js';
import { toPublicShop, type PublicShop } from './public-shop.js';

/** Brand Space (`PUB-08`, этап 4.4): витрина бренда с опубликованными блоками. */
export interface BrandSpaceView extends PublicShop {
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
}

/** «О бренде и процессе» (`PUB-10`): только блоки истории, процесса, команды и ссылок. */
export interface BrandAboutView {
  readonly shop: PublicShop;
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
}

/** Условия бренда (`PUB-11`): доставка, возврат, производство и юрлицо продавца. */
export interface BrandTermsView {
  readonly shop: PublicShop;
  readonly brand: BrandPublicInfo;
  readonly terms: BrandTerms;
}

/** Карточка директории брендов (`PUB-07`, этап 4.5): бренд, категории, мини-витрина. */
export interface BrandDirectoryItemView extends Omit<BrandDirectoryItem, 'shop'> {
  readonly shop: PublicShop;
}

/** Ответ `GET /api/brands`: A–Z, фильтры и фасеты директории. */
export interface BrandDirectoryResponse {
  readonly items: readonly BrandDirectoryItemView[];
  readonly total: number;
  readonly facets: BrandDirectoryFacets;
}

/** Ответ `GET /api/new-brands` (`PUB-14`): бренды, допущенные за 90 дней. */
export interface NewBrandsResponse {
  readonly items: readonly BrandDirectoryItemView[];
}

/** Внутренняя сущность бренда → публичная карточка: владелец и контакты не отдаются. */
export function toBrandDirectoryItemView(item: BrandDirectoryItem): BrandDirectoryItemView {
  return { ...item, shop: toPublicShop(item.shop) };
}

/**
 * Публичные страницы бренда (этап 4.4): витрина, «О бренде» и условия. Правила
 * видимости те же, что у `/api/shops/:slug`: приостановленный бренд — `410
 * SHOP_SUSPENDED` (`SYS-10`), скрытый или не прошедший допуск — `404 SHOP_NOT_FOUND`.
 * С этапа 4.5 здесь же директория брендов (`GET /api/brands`, `PUB-07`).
 */
@Controller('brands')
export class BrandsController {
  constructor(
    private readonly space: SpaceService,
    private readonly directory: BrandDirectoryService,
  ) {}

  /**
   * Директория брендов (`PUB-07`, `CAT-15`): A–Z, фильтры по категории, городу,
   * «новым» и поиск по названию. Объявлена **до** `:slug`, иначе `:slug` перехватит `/brands`.
   */
  @Get()
  async list(
    @Query(new ZodValidationPipe(brandDirectoryQuerySchema)) query: BrandDirectoryQueryBody,
  ): Promise<BrandDirectoryResponse> {
    const view = await this.directory.listDirectory({
      ...(query.category ? { category: query.category } : {}),
      ...(query.city ? { city: query.city } : {}),
      newOnly: query.new === 'true',
      ...(query.q ? { q: query.q } : {}),
    });
    return {
      items: view.items.map(toBrandDirectoryItemView),
      total: view.total,
      facets: view.facets,
    };
  }

  @Get(':slug')
  async brandSpace(@Param('slug') slug: string): Promise<BrandSpaceView> {
    const data = await this.space.getPublicSpace(slug);
    return { ...toPublicShop(data.shop), blocks: data.blocks, brand: data.brand };
  }

  @Get(':slug/about')
  async about(@Param('slug') slug: string): Promise<BrandAboutView> {
    const data = await this.space.getPublicAbout(slug);
    return { shop: toPublicShop(data.shop), blocks: data.blocks, brand: data.brand };
  }

  @Get(':slug/terms')
  async terms(@Param('slug') slug: string): Promise<BrandTermsView> {
    const data = await this.space.getPublicTerms(slug);
    return { shop: toPublicShop(data.shop), brand: data.brand, terms: data.terms };
  }
}
