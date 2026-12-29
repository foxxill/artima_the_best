import { Controller, Get, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  metaQuerySchema,
  searchQuerySchema,
  similarQuerySchema,
  suggestQuerySchema,
  type MetaQueryBody,
  type SearchQueryBody,
  type SimilarQueryBody,
  type SuggestQueryBody,
} from '../application/dto/search.query.js';
import { SearchService } from '../application/search.service.js';
import type {
  SearchMeta,
  SearchResult,
  SearchSuggestResult,
  SimilarResult,
} from '../domain/search-result.entity.js';

@Controller()
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('search')
  find(
    @Query(new ZodValidationPipe(searchQuerySchema)) query: SearchQueryBody,
  ): Promise<SearchResult> {
    return this.search.searchProducts(query);
  }

  /** Подсказки строки поиска (`AI-F02`, этап 5.1). */
  @Get('search/suggest')
  suggest(
    @Query(new ZodValidationPipe(suggestQuerySchema)) query: SuggestQueryBody,
  ): Promise<SearchSuggestResult> {
    return this.search.suggest(query);
  }

  /** Чипы атрибутов с уверенностью (`AI-F04`, этап 5.1). */
  @Get('search/meta')
  meta(@Query(new ZodValidationPipe(metaQuerySchema)) query: MetaQueryBody): Promise<SearchMeta> {
    return this.search.getMeta(query);
  }

  @Get('products/:productId/similar')
  similar(
    @Param('productId') productId: string,
    @Query(new ZodValidationPipe(similarQuerySchema)) query: SimilarQueryBody,
  ): Promise<SimilarResult> {
    return this.search.getSimilar(productId, query.limit);
  }
}
