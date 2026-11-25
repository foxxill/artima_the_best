import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { ObjectStorage } from '../../../shared/kernel/storage/object-storage.js';
import type {
  AllowedImageContentType,
  CompletedMedia,
  MediaAsset,
  UploadIntent,
} from '../domain/media.entity.js';
import { MediaRepository } from '../domain/media.repository.js';
import { ImageProcessor } from '../domain/ports/image-processor.port.js';
import { derivativeKey, sourceKey } from '../domain/storage-key.js';

/**
 * Публичный API модуля `media` (MVP §4): presigned загрузка, подтверждение,
 * публичные URL для `catalog`. Модуль не знает, к какому товару относится файл.
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly media: MediaRepository,
    private readonly storage: ObjectStorage,
    private readonly images: ImageProcessor,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async createUploadIntent(
    ownerUserId: string,
    input: { readonly contentType: AllowedImageContentType; readonly sizeBytes: number },
  ): Promise<UploadIntent> {
    const bucket = this.requireBucket();
    if (input.sizeBytes > this.config.MEDIA_MAX_BYTES) {
      throw tooLarge(this.config.MEDIA_MAX_BYTES);
    }

    const asset = await this.media.createPending({
      ownerUserId,
      purpose: 'PRODUCT',
      bucket,
      // Ключ не зависит от id: id генерирует Prisma при вставке.
      storageKey: sourceKey(randomUUID()),
      mimeType: input.contentType,
      sizeBytes: input.sizeBytes,
    });

    const uploadUrl = await this.storage.presignPut(asset.storageKey, {
      contentType: input.contentType,
      expiresInSeconds: this.config.MEDIA_UPLOAD_TTL_SECONDS,
    });

    return {
      mediaId: asset.id,
      uploadUrl,
      expiresAt: new Date(Date.now() + this.config.MEDIA_UPLOAD_TTL_SECONDS * 1000),
      maxBytes: this.config.MEDIA_MAX_BYTES,
    };
  }

  async completeUpload(ownerUserId: string, mediaId: string): Promise<CompletedMedia> {
    this.requireBucket();

    const asset = await this.media.findById(mediaId);
    // Чужой файл неотличим от несуществующего: не раскрываем id (MVP §10).
    if (!asset || asset.ownerUserId !== ownerUserId || asset.purpose !== 'PRODUCT') {
      throw DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден');
    }
    if (asset.status === 'READY') {
      return toCompleted(asset, this.storage);
    }
    if (asset.status === 'DELETED') {
      throw DomainError.notFound('MEDIA_NOT_FOUND', 'Файл удалён');
    }

    const stat = await this.storage.head(asset.storageKey);
    if (!stat) {
      throw DomainError.validation('MEDIA_UPLOAD_MISSING', 'Файл не загружен в хранилище');
    }
    if (stat.sizeBytes > this.config.MEDIA_MAX_BYTES) {
      await this.storage.delete(asset.storageKey);
      await this.media.markFailed(asset.id);
      throw tooLarge(this.config.MEDIA_MAX_BYTES);
    }

    const object = await this.storage.get(asset.storageKey);

    let processed;
    try {
      processed = await this.images.process(object.body);
    } catch (error) {
      await this.media.markFailed(asset.id);
      throw error;
    }

    for (const variant of processed.variants) {
      await this.storage.put(derivativeKey(asset.id, variant.kind), {
        body: variant.body,
        contentType: 'image/webp',
      });
    }

    const ready = await this.media.markReady(asset.id, {
      mimeType: processed.mimeType,
      sizeBytes: processed.sizeBytes,
      width: processed.width,
      height: processed.height,
      checksumSha256: processed.checksumSha256,
      derivatives: processed.variants.map((variant) => ({
        kind: variant.kind,
        storageKey: derivativeKey(asset.id, variant.kind),
        width: variant.width,
        height: variant.height,
        sizeBytes: variant.sizeBytes,
      })),
    });

    // Исходник мог содержать EXIF и не должен раздаваться. Удаляем после `READY`,
    // чтобы повторный `complete` при сбое транзакции мог перечитать файл.
    try {
      await this.storage.delete(asset.storageKey);
    } catch (error) {
      this.logger.warn(`Не удалось удалить исходник медиа ${asset.id}: ${String(error)}`);
    }

    return toCompleted(ready, this.storage);
  }

  /**
   * Публичные URL готовых файлов. `catalog` не читает `media.*` (MVP §4),
   * поэтому URL приходят через этот метод.
   */
  async getPublicUrls(mediaIds: readonly string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (mediaIds.length === 0) {
      return result;
    }

    for (const asset of await this.media.findByIds(mediaIds)) {
      if (asset.status !== 'READY') {
        continue;
      }
      const full = asset.derivatives.find((derivative) => derivative.kind === 'full');
      if (full) {
        result.set(asset.id, this.storage.publicUrl(full.storageKey));
      }
    }
    return result;
  }

  /** Перед привязкой к товару: файл существует, принадлежит продавцу и готов. */
  async assertAttachable(ownerUserId: string, mediaIds: readonly string[]): Promise<void> {
    const uniqueIds = [...new Set(mediaIds)];
    if (uniqueIds.length === 0) {
      return;
    }

    const assets = await this.media.findByIds(uniqueIds);
    const byId = new Map(assets.map((asset) => [asset.id, asset]));

    for (const mediaId of uniqueIds) {
      const asset = byId.get(mediaId);
      if (!asset || asset.ownerUserId !== ownerUserId) {
        throw DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден');
      }
      if (asset.status !== 'READY') {
        throw DomainError.validation('MEDIA_NOT_READY', 'Файл ещё не обработан');
      }
    }
  }

  private requireBucket(): string {
    if (!this.config.isMediaConfigured || !this.config.S3_BUCKET) {
      throw new DomainError(
        'MEDIA_UNAVAILABLE',
        'Загрузка файлов не настроена: нет S3-хранилища',
        undefined,
        503,
      );
    }
    return this.config.S3_BUCKET;
  }
}

function toCompleted(asset: MediaAsset, storage: ObjectStorage): CompletedMedia {
  const full = asset.derivatives.find((derivative) => derivative.kind === 'full');
  if (!full) {
    throw new Error(`MEDIA_DERIVATIVE_MISSING: ${asset.id}`);
  }

  const urlOf = (kind: 'full' | 'card' | 'thumb'): string => {
    const derivative = asset.derivatives.find((item) => item.kind === kind) ?? full;
    return storage.publicUrl(derivative.storageKey);
  };

  return {
    id: asset.id,
    status: 'READY',
    width: asset.width ?? full.width,
    height: asset.height ?? full.height,
    urls: { full: urlOf('full'), card: urlOf('card'), thumb: urlOf('thumb') },
  };
}

function tooLarge(maxBytes: number): DomainError {
  return new DomainError(
    'MEDIA_TOO_LARGE',
    `Файл больше ${Math.floor(maxBytes / 1024 / 1024)} МБ`,
    { maxBytes },
    413,
  );
}
