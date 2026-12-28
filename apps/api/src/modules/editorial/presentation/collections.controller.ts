import { Controller, Get, Param } from '@nestjs/common';
import type { CollectionSummary } from '../domain/collection.entity.js';
import {
  EditorialService,
  type CollectionView,
  type ProductEditorialLabel,
} from '../application/editorial.service.js';

/** Публичные подборки ARTIMA SELECTS: только опубликованные. */
@Controller('collections')
export class CollectionsController {
  constructor(private readonly editorial: EditorialService) {}

  @Get()
  list(): Promise<CollectionSummary[]> {
    return this.editorial.listPublished();
  }

  /**
   * Метка редакции на PDP (`PDP-22`, этап 4.3): `{ collection }` или `{ collection: null }`.
   * Объявлена до `:slug`, чтобы путь `product/:productId` не перехватывался.
   */
  @Get('product/:productId')
  productLabel(@Param('productId') productId: string): Promise<ProductEditorialLabel> {
    return this.editorial.getProductLabel(productId);
  }

  @Get(':slug')
  get(@Param('slug') slug: string): Promise<CollectionView> {
    return this.editorial.getPublished(slug);
  }
}