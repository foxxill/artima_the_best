import { Controller, Get, Param } from '@nestjs/common';
import type { CollectionSummary } from '../domain/collection.entity.js';
import { EditorialService, type CollectionView } from '../application/editorial.service.js';

/** Публичные подборки ARTIMA SELECTS: только опубликованные. */
@Controller('collections')
export class CollectionsController {
  constructor(private readonly editorial: EditorialService) {}

  @Get()
  list(): Promise<CollectionSummary[]> {
    return this.editorial.listPublished();
  }

  @Get(':slug')
  get(@Param('slug') slug: string): Promise<CollectionView> {
    return this.editorial.getPublished(slug);
  }
}