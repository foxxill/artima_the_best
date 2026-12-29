import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { AiHistoryService } from '../application/ai-history.service.js';
import { aiTrainingSchema, type AiTrainingBody } from '../application/dto/ai-history.dto.js';
import type { AiHistoryView } from '../domain/search-quality.entity.js';

/**
 * История AI и приватность (`AI-F17`, `ACC-22`, PRODUCT_MAP §6.4, этап 5.4):
 * только для вошедшего — гостю история недоступна (у него текущая сессия-cookie).
 * Удаление элемента удаляет файл референса и производный вектор; бренды референсы
 * не видят — доступ к ним есть только у владельца.
 */
@Controller('me')
@UseGuards(AuthGuard)
export class MeAiHistoryController {
  constructor(private readonly history: AiHistoryService) {}

  /** Запросы и референсы пользователя, свежие первыми, и состояние согласия. */
  @Get('ai-history')
  get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<AiHistoryView> {
    return this.history.getHistory(principal.userId);
  }

  /** Удаление всей истории: запросы, референсы, файлы и векторы. */
  @Delete('ai-history')
  @HttpCode(204)
  async deleteAll(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.history.deleteAll(principal.userId);
  }

  /** Удаление одного элемента истории; чужой или неизвестный — `404 AI_HISTORY_NOT_FOUND`. */
  @Delete('ai-history/:id')
  @HttpCode(204)
  async deleteItem(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<void> {
    await this.history.deleteItem(principal.userId, id);
  }

  /** Согласие на обучение моделей (`ACC-20`): opt-in, по умолчанию выключен. */
  @Patch('privacy/ai-training')
  setTraining(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(aiTrainingSchema)) body: AiTrainingBody,
  ): Promise<{ readonly aiTrainingOptIn: boolean }> {
    return this.history.setTrainingOptIn(principal.userId, body.optIn);
  }
}
