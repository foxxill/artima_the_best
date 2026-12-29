import { Body, Controller, Get, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  goldenBodySchema,
  qualityQuerySchema,
  synonymsBodySchema,
  type GoldenBody,
  type QualityQueryBody,
  type SynonymsBody,
} from '../application/dto/search-quality.dto.js';
import {
  SearchQualityService,
  type SearchQualityView,
} from '../application/search-quality.service.js';
import type {
  AdminSynonymRecord,
  GoldenQueryRecord,
  SearchQualitySnapshotRecord,
} from '../domain/search-quality.entity.js';

/**
 * Консоль качества поиска (`ADM-33`, `AI-A04`, PRODUCT_MAP §6.5, этап 5.3):
 * метрики периода, срезы для сравнения версий ранжирования, golden set и словарь
 * синонимов (`ST-17`). Доступ — `ADMIN` и `EDITOR` (матрица §8.3: `ADM-33`),
 * модератор получает `403 ROLE_REQUIRED`; нужна включённая 2FA.
 */
@Controller('admin/search-quality')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'EDITOR')
@RequireMfa()
export class AdminSearchQualityController {
  constructor(private readonly quality: SearchQualityService) {}

  /** Живые метрики периода, последний срез и состояние golden set. */
  @Get()
  view(@Query(new ZodValidationPipe(qualityQuerySchema)) query: QualityQueryBody): Promise<SearchQualityView> {
    return this.quality.getQuality(query.days);
  }

  /** Срез периода с `NDCG@10` на golden set: с ним сравнивают следующую версию. */
  @Post('snapshots')
  snapshot(
    @Query(new ZodValidationPipe(qualityQuerySchema)) query: QualityQueryBody,
  ): Promise<SearchQualitySnapshotRecord> {
    return this.quality.createSnapshot(query.days);
  }

  /** Golden set: запросы с разметкой релевантных товаров. */
  @Get('golden')
  golden(): Promise<GoldenQueryRecord[]> {
    return this.quality.listGolden();
  }

  /** Разметка golden set: запросы добавляются и обновляются по тексту запроса. */
  @Put('golden')
  updateGolden(
    @Body(new ZodValidationPipe(goldenBodySchema)) body: GoldenBody,
  ): Promise<GoldenQueryRecord[]> {
    return this.quality.updateGolden(body.items);
  }

  /** Словарь синонимов и транслитерации (`ST-17`): включая неактивные записи. */
  @Get('synonyms')
  synonyms(): Promise<AdminSynonymRecord[]> {
    return this.quality.listSynonyms();
  }

  /** Правка словаря синонимов: термины нормализуются (нижний регистр, `ё` → `е`). */
  @Put('synonyms')
  updateSynonyms(
    @Body(new ZodValidationPipe(synonymsBodySchema)) body: SynonymsBody,
  ): Promise<AdminSynonymRecord[]> {
    return this.quality.updateSynonyms(body.items);
  }
}
