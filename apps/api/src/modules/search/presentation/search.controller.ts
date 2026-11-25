import { Controller, Get, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  searchQuerySchema,
  similarQuerySchema,
  type SearchQueryBody,
  type SimilarQueryBody,
} from '../application/dto/search.query.js';
import { SearchService } from '../application/search.service.js';
import type { SearchResult, SimilarResult } from '../domain/search-result.entity.js';

@Controller()
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('search')
  find(
    @Query(new ZodValidationPipe(searchQuerySchema)) query: SearchQueryBody,
  ): Promise<SearchResult> {
    return this.search.searchProducts(query);
  }

  @Get('products/:productId/similar')
  similar(
    @Param('productId') productId: string,
    @Query(new ZodValidationPipe(similarQuerySchema)) query: SimilarQueryBody,
  ): Promise<SimilarResult> {
    return this.search.getSimilar(productId, query.limit);
  }
}
