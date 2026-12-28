import { Controller, Get, Param } from '@nestjs/common';
import type { BrandPublicInfo } from '../application/brand-public.service.js';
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

/**
 * Публичные страницы бренда (этап 4.4): витрина, «О бренде» и условия. Правила
 * видимости те же, что у `/api/shops/:slug`: приостановленный бренд — `410
 * SHOP_SUSPENDED` (`SYS-10`), скрытый или не прошедший допуск — `404 SHOP_NOT_FOUND`.
 */
@Controller('brands')
export class BrandsController {
  constructor(private readonly space: SpaceService) {}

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
