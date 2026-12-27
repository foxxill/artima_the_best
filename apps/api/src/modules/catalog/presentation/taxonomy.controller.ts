import { Controller, Get } from '@nestjs/common';
import { TaxonomyService, type PublicTaxonomyView } from '../application/taxonomy.service.js';

/** Публичная таксономия (этап 1.2): дерево видимых категорий и активный словарь. */
@Controller('taxonomy')
export class TaxonomyController {
  constructor(private readonly taxonomy: TaxonomyService) {}

  @Get()
  get(): Promise<PublicTaxonomyView> {
    return this.taxonomy.getTaxonomy();
  }
}
