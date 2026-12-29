import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { CurrentPrincipalOptional } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import { OptionalAuthGuard } from '../../../shared/kernel/web/auth/optional-auth.guard.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import {
  ensureGuestSessionId,
  readGuestSessionId,
} from '../../../shared/kernel/web/guest-session.js';
import type { HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  imageSearchSchema,
  metaQuerySchema,
  searchQuerySchema,
  similarQuerySchema,
  suggestQuerySchema,
  type ImageSearchBody,
  type MetaQueryBody,
  type SearchQueryBody,
  type SimilarQueryBody,
  type SuggestQueryBody,
} from '../application/dto/search.query.js';
import {
  searchFeedbackSchema,
  type SearchFeedbackBody,
} from '../application/dto/search-quality.dto.js';
import { SearchQualityService } from '../application/search-quality.service.js';
import { SearchService } from '../application/search.service.js';
import { VisualSearchService } from '../application/visual-search.service.js';
import type { ImageReferenceOwner } from '../domain/image-reference.entity.js';
import type { VisualSearchResult } from '../domain/image-reference.entity.js';
import type {
  SearchMeta,
  SearchResult,
  SearchSuggestResult,
  SimilarResult,
} from '../domain/search-result.entity.js';

interface GuestRequest {
  cookies?: Record<string, string | undefined>;
}

@Controller()
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly visualSearch: VisualSearchService,
    private readonly quality: SearchQualityService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('search')
  @UseGuards(OptionalAuthGuard)
  find(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Query(new ZodValidationPipe(searchQuerySchema)) query: SearchQueryBody,
  ): Promise<SearchResult> {
    // Вошедшему запрос попадает в историю AI (`ACC-22`, этап 5.4); гостю — нет.
    return this.search.searchProducts(query, principal ? { userId: principal.userId } : {});
  }

  /**
   * Обратная связь по выдаче (`AI-F10`, этап 5.3): «полезно / не то» + причина.
   * Доступна и гостю: оценка выдачи не требует входа.
   */
  @Post('search/feedback')
  @UseGuards(OptionalAuthGuard)
  feedback(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Body(new ZodValidationPipe(searchFeedbackSchema)) body: SearchFeedbackBody,
  ): Promise<{ readonly id: string }> {
    return this.quality.submitFeedback(body, principal?.userId);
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

  /**
   * Визуальный поиск (`AI-F05`, `AI-03`, этап 5.2): референс загружается
   * двухфазно через `media` (`purpose: SEARCH_REFERENCE`), здесь — признаки и выдача.
   * Гость получает гостевую сессию-cookie; вошедшему референс принадлежит по userId.
   */
  @Post('search/image')
  @UseGuards(OptionalAuthGuard)
  createImageReference(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: GuestRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
    @Body(new ZodValidationPipe(imageSearchSchema)) body: ImageSearchBody,
  ): Promise<VisualSearchResult> {
    const owner: ImageReferenceOwner = principal
      ? { userId: principal.userId }
      : { guestSessionId: ensureGuestSessionId(request, response, this.config) };
    return this.visualSearch.createReference(owner, body);
  }

  /** Выдача по сохранённому референсу (`AI-F05`, этап 5.2): только владельцу. */
  @Get('search/image/:refId')
  @UseGuards(OptionalAuthGuard)
  getImageReference(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: GuestRequest,
    @Param('refId') refId: string,
  ): Promise<VisualSearchResult> {
    return this.visualSearch.getReference(ownerOf(principal, request), refId);
  }

  /** Удаление референса (`AI-F05`, §6.4): файл и вектор уходят вместе. */
  @Delete('search/image/:refId')
  @UseGuards(OptionalAuthGuard)
  @HttpCode(204)
  async deleteImageReference(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: GuestRequest,
    @Param('refId') refId: string,
  ): Promise<void> {
    await this.visualSearch.deleteReference(ownerOf(principal, request), refId);
  }
}

/** Владелец для чтения и удаления: без входа и без cookie — пустой (ответ `404`). */
function ownerOf(
  principal: AuthenticatedPrincipal | undefined,
  request: GuestRequest,
): ImageReferenceOwner {
  if (principal) {
    return { userId: principal.userId };
  }
  const sessionId = readGuestSessionId(request);
  return sessionId ? { guestSessionId: sessionId } : {};
}
