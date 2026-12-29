import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { guestOwnerId } from '../../../shared/kernel/web/guest-session.js';
import { MediaService } from '../../media/index.js';
import { ShopsService } from '../../shops/index.js';
import { describeImage, featuresToQuery } from '../domain/image-features.js';
import type {
  ImageCrop,
  ImageReferenceOwner,
  ImageReferenceRecord,
  VisualSearchResult,
} from '../domain/image-reference.entity.js';
import { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import { ImageAnalyzer } from '../domain/ports/image-analyzer.port.js';
import { ImageModerationPort } from '../domain/ports/image-moderation.port.js';
import type { SearchItem } from '../domain/search-result.entity.js';
import { SearchRepository } from '../domain/search.repository.js';
import { toSearchItems } from './search-items.js';

/** Поиск не ждёт модель дольше, чем текстовый запрос (MVP §7.5). */
const QUERY_EMBEDDING_TIMEOUT_MS = 5_000;
const VISUAL_SEARCH_LIMIT = 24;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ошибки `media`, которые для визуального поиска означают «фото не подошло». */
const REJECTABLE_MEDIA_CODES = new Set([
  'MEDIA_INVALID_IMAGE',
  'MEDIA_TOO_LARGE',
  'MEDIA_UPLOAD_MISSING',
  'MEDIA_NOT_READY',
]);

/**
 * Визуальный поиск (`AI-F05`, `AI-03`, PRODUCT_MAP §6.2, этап 5.2): приватный
 * референс → признаки кадра («предположительно») → эмбеддинг описания → выдача
 * по вектору товаров, при недоступном AI — по словам (`degraded: true`).
 * Референс живёт до TTL (`D-15`), затем удаляется вместе с файлом и вектором.
 */
@Injectable()
export class VisualSearchService {
  private readonly logger = new Logger(VisualSearchService.name);

  constructor(
    private readonly search: SearchRepository,
    private readonly provider: EmbeddingProvider,
    private readonly shops: ShopsService,
    private readonly media: MediaService,
    private readonly analyzer: ImageAnalyzer,
    private readonly moderation: ImageModerationPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** `POST /api/search/image`: загрузка подтверждена, считаем признаки и выдачу. */
  async createReference(
    owner: ImageReferenceOwner,
    input: { readonly mediaId: string; readonly crop?: ImageCrop },
  ): Promise<VisualSearchResult> {
    const ownerId = ownerIdOf(owner);
    await this.completeUpload(ownerId, input.mediaId);
    const image = await this.media.readReference(ownerId, input.mediaId);

    const verdict = await this.moderation.check({
      width: image.width,
      height: image.height,
      sizeBytes: image.sizeBytes,
      mimeType: image.mimeType,
    });
    if (!verdict.allowed) {
      throw rejected(verdict.reason);
    }

    const analysis = await this.analyzer.analyze({
      body: image.body,
      ...(input.crop ? { crop: input.crop } : {}),
    });
    const description = describeImage(analysis);
    const vector = await this.embed(description.text);
    const model = vector ? this.provider.model : '';
    const items = await this.findItems(vector, description.fallbackQuery, model);

    // TTL референса (`D-15`): у гостя — `AI_IMAGE_REFERENCE_TTL_DAYS`, у вошедшего —
    // история AI (`AI_HISTORY_TTL_DAYS`, этап 5.4): референс живёт до удаления пользователем.
    const ttlDays = owner.userId
      ? this.config.AI_HISTORY_TTL_DAYS
      : this.config.AI_IMAGE_REFERENCE_TTL_DAYS;
    const expiresAt = new Date(Date.now() + ttlDays * DAY_MS);
    const refId = await this.search.saveImageReference({
      owner,
      mediaId: input.mediaId,
      model,
      vector,
      features: description.features,
      expiresAt,
    });
    // Пока референс жив, файл не должен удаляться как осиротевший.
    await this.media.syncReferenceMedia(ownerId, refId, [input.mediaId]);

    return {
      refId,
      status: 'READY',
      features: description.features,
      items,
      degraded: vector === null,
      expiresAt,
    };
  }

  /** `GET /api/search/image/:refId`: выдача пересчитывается по сохранённому вектору. */
  async getReference(owner: ImageReferenceOwner, refId: string): Promise<VisualSearchResult> {
    const record = await this.requireReference(owner, refId);
    const items = await this.findItems(
      record.vector,
      featuresToQuery(record.features),
      record.model,
    );
    return {
      refId: record.id,
      status: record.status,
      features: record.features,
      items,
      degraded: record.vector === null,
      expiresAt: record.expiresAt,
    };
  }

  /** `DELETE /api/search/image/:refId`: вектор и файл удаляются вместе. */
  async deleteReference(owner: ImageReferenceOwner, refId: string): Promise<void> {
    const record = await this.search.findImageReference(refId);
    if (!record) {
      // Повторное удаление — не ошибка: референса уже нет.
      return;
    }
    if (!isOwner(record, owner)) {
      throw referenceNotFound();
    }
    await this.removeReference(record);
  }

  /** Maintenance (`D-15`): истёкшие референсы удаляются вместе с файлами. */
  async cleanupExpired(limit: number): Promise<number> {
    const expired = await this.search.findExpiredImageReferences(new Date(), limit);
    let removed = 0;
    for (const reference of expired) {
      await this.search.deleteImageReference(reference.id);
      await this.media.detachReferenceMedia(reference.id);
      await this.media.deleteReference(reference.mediaId);
      removed += 1;
    }
    return removed;
  }

  private async removeReference(record: ImageReferenceRecord): Promise<void> {
    await this.search.deleteImageReference(record.id);
    await this.media.detachReferenceMedia(record.id);
    await this.media.deleteReference(record.mediaId);
  }

  private async requireReference(
    owner: ImageReferenceOwner,
    refId: string,
  ): Promise<ImageReferenceRecord> {
    const record = await this.search.findImageReference(refId);
    if (
      !record ||
      !isOwner(record, owner) ||
      record.status === 'DELETED' ||
      record.expiresAt.getTime() <= Date.now()
    ) {
      throw referenceNotFound();
    }
    return record;
  }

  /** Подтверждение загрузки: идемпотентно, «неподошедшее» фото — `422 IMAGE_REJECTED`. */
  private async completeUpload(ownerId: string, mediaId: string): Promise<void> {
    try {
      await this.media.completeUpload(ownerId, mediaId);
    } catch (error) {
      if (isDomainError(error) && REJECTABLE_MEDIA_CODES.has(error.code)) {
        throw rejected();
      }
      throw error;
    }
  }

  private async findItems(
    vector: readonly number[] | null,
    query: string,
    model: string,
  ): Promise<SearchItem[]> {
    const shopIds = await this.shops.listActiveShopIds();
    if (shopIds.length === 0) {
      return [];
    }
    const filters = { shopIds, inStock: false, limit: VISUAL_SEARCH_LIMIT };
    const rows = vector
      ? await this.search.searchByVector({ ...filters, vector, model })
      : await this.search.searchByText({ ...filters, query });
    return toSearchItems(rows, this.shops);
  }

  /** `null` — провайдер недоступен: выдача строится по словам (`degraded: true`). */
  private async embed(text: string): Promise<number[] | null> {
    try {
      const [vector] = await this.provider.embed([text], { timeoutMs: QUERY_EMBEDDING_TIMEOUT_MS });
      if (!vector || vector.length !== this.provider.dimensions) {
        throw new Error(
          `EMBEDDING_DIMENSION_MISMATCH: ожидалось ${this.provider.dimensions}, получено ${vector?.length ?? 0}`,
        );
      }
      return vector;
    } catch (error) {
      this.logger.warn(`вектор изображения недоступен, выдача по словам: ${describe(error)}`);
      return null;
    }
  }
}

/** Владелец файла в `media`: id пользователя или `guest:<sessionId>`. */
function ownerIdOf(owner: ImageReferenceOwner): string {
  if (owner.userId !== undefined) {
    return owner.userId;
  }
  if (owner.guestSessionId !== undefined) {
    return guestOwnerId(owner.guestSessionId);
  }
  throw new Error('IMAGE_REFERENCE_OWNER_REQUIRED');
}

function isOwner(record: ImageReferenceRecord, owner: ImageReferenceOwner): boolean {
  if (owner.userId !== undefined) {
    return record.userId === owner.userId;
  }
  if (owner.guestSessionId !== undefined) {
    return record.guestSessionId === owner.guestSessionId;
  }
  return false;
}

function referenceNotFound(): DomainError {
  return DomainError.notFound('IMAGE_REFERENCE_NOT_FOUND', 'Референс не найден');
}

/** Нейтральный отказ (`AI-F05`, PRODUCT_MAP §6.4): причина не раскрывается. */
function rejected(reason?: string): DomainError {
  return DomainError.validation(
    'IMAGE_REJECTED',
    'Не удалось обработать изображение. Попробуйте другое фото.',
    reason ? { reason } : undefined,
  );
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
