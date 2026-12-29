import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { AuthService } from '../../identity/index.js';
import { MediaService } from '../../media/index.js';
import type { AiHistoryItem, AiHistoryView } from '../domain/search-quality.entity.js';
import { SearchRepository } from '../domain/search.repository.js';

/** Сколько элементов истории отдаётся за раз: список — обзор, не архив. */
const HISTORY_LIMIT = 50;

/**
 * История AI и приватность (`AI-F17`, `ACC-22`, PRODUCT_MAP §6.4, этап 5.4):
 * текстовые запросы и референсы визуального поиска вошедшего пользователя.
 * Гостю история недоступна — у него только текущая сессия (cookie `guest_session`).
 * Удаление элемента удаляет файл референса и его вектор; бренды референсы не видят.
 */
@Injectable()
export class AiHistoryService {
  constructor(
    private readonly search: SearchRepository,
    private readonly media: MediaService,
    private readonly identity: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** `GET /api/me/ai-history`: запросы и референсы пользователя, свежие первыми. */
  async getHistory(userId: string): Promise<AiHistoryView> {
    const [queries, references, aiTrainingOptIn] = await Promise.all([
      this.search.findUserSearchQueries(userId, HISTORY_LIMIT),
      this.search.findUserImageReferences(userId),
      this.identity.getAiTrainingOptIn(userId),
    ]);

    const items: AiHistoryItem[] = [
      ...queries.map((query) => ({
        id: query.id,
        kind: 'QUERY' as const,
        createdAt: query.createdAt,
        query: query.raw,
        normalized: query.normalized,
        intent: query.intent,
        expiresAt: query.expiresAt,
      })),
      ...references
        .filter((reference) => reference.expiresAt.getTime() > Date.now())
        .map((reference) => ({
          id: reference.id,
          kind: 'IMAGE' as const,
          createdAt: reference.createdAt,
          refId: reference.id,
          features: reference.features,
          expiresAt: reference.expiresAt,
        })),
    ].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());

    return {
      items: items.slice(0, HISTORY_LIMIT),
      aiTrainingOptIn,
      retentionDays: {
        queries: this.config.AI_HISTORY_TTL_DAYS,
        images: this.config.AI_HISTORY_TTL_DAYS,
      },
    };
  }

  /** `DELETE /api/me/ai-history`: вся история — запросы, референсы, файлы и векторы. */
  async deleteAll(userId: string): Promise<void> {
    await this.search.deleteUserSearchQueries(userId);
    const references = await this.search.findUserImageReferences(userId);
    for (const reference of references) {
      await this.removeReference(reference.id, reference.mediaId);
    }
  }

  /** `DELETE /api/me/ai-history/:id`: один элемент; чужой или неизвестный — `404`. */
  async deleteItem(userId: string, id: string): Promise<void> {
    if (await this.search.deleteUserSearchQuery(id, userId)) {
      return;
    }
    const reference = await this.search.findImageReference(id);
    if (!reference || reference.userId !== userId) {
      throw DomainError.notFound('AI_HISTORY_NOT_FOUND', 'Запись истории не найдена');
    }
    await this.removeReference(reference.id, reference.mediaId);
  }

  /** `PATCH /api/me/privacy/ai-training`: согласие на обучение моделей (opt-in). */
  async setTrainingOptIn(userId: string, optIn: boolean): Promise<{ readonly aiTrainingOptIn: boolean }> {
    const saved = await this.identity.setAiTrainingOptIn(userId, optIn);
    return { aiTrainingOptIn: saved };
  }

  /** Референс уходит вместе с вектором, привязкой файла и самим файлом (§6.4). */
  private async removeReference(id: string, mediaId: string): Promise<void> {
    await this.search.deleteImageReference(id);
    await this.media.detachReferenceMedia(id);
    await this.media.deleteReference(mediaId);
  }
}
