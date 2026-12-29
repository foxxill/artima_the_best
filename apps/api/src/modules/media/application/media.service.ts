import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { ObjectStorage } from '../../../shared/kernel/storage/object-storage.js';
import type {
  AllowedImageContentType,
  CompletedMedia,
  CompletedReferenceMedia,
  MediaAsset,
  MediaDerivativeKind,
  MediaImageFacts,
  MediaPublicUrls,
  MediaPurpose,
  ReferenceImage,
  UploadIntent,
} from '../domain/media.entity.js';
import { MediaRepository } from '../domain/media.repository.js';
import { ImageProcessor } from '../domain/ports/image-processor.port.js';
import { derivativeKey, privateDerivativeKey, sourceKey } from '../domain/storage-key.js';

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
    input: {
      readonly contentType: AllowedImageContentType;
      readonly sizeBytes: number;
      /** Назначение файла (этап 5.2): по умолчанию — фото товара. */
      readonly purpose?: MediaPurpose;
    },
  ): Promise<UploadIntent> {
    const bucket = this.requireBucket();
    if (input.sizeBytes > this.config.MEDIA_MAX_BYTES) {
      throw tooLarge(this.config.MEDIA_MAX_BYTES);
    }

    const asset = await this.media.createPending({
      ownerUserId,
      purpose: input.purpose ?? 'PRODUCT',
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

  async completeUpload(
    ownerUserId: string,
    mediaId: string,
  ): Promise<CompletedMedia | CompletedReferenceMedia> {
    this.requireBucket();

    const asset = await this.media.findById(mediaId);
    // Чужой файл неотличим от несуществующего: не раскрываем id (MVP §10).
    if (!asset || asset.ownerUserId !== ownerUserId) {
      throw DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден');
    }
    if (asset.status === 'READY') {
      return asset.purpose === 'SEARCH_REFERENCE'
        ? toCompletedReference(asset)
        : toCompleted(asset, this.storage);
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

    const isReference = asset.purpose === 'SEARCH_REFERENCE';
    const keyOf = (kind: MediaDerivativeKind): string =>
      isReference ? privateDerivativeKey(asset.id, kind) : derivativeKey(asset.id, kind);
    // Референсу нужен только нормализованный webp: остальные проекции — публичные.
    const variants = isReference
      ? processed.variants.filter((variant) => variant.kind === 'full')
      : processed.variants;

    for (const variant of variants) {
      await this.storage.put(keyOf(variant.kind), {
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
      derivatives: variants.map((variant) => ({
        kind: variant.kind,
        storageKey: keyOf(variant.kind),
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

    return isReference ? toCompletedReference(ready) : toCompleted(ready, this.storage);
  }

  /**
   * Байты приватного файла референса (этап 5.2): `search` не читает `media.*`
   * и не знает ключей хранилища — анализ изображения идёт по этому методу.
   */
  async readReference(ownerUserId: string, mediaId: string): Promise<ReferenceImage> {
    this.requireBucket();

    const asset = await this.media.findById(mediaId);
    if (!asset || asset.ownerUserId !== ownerUserId || asset.purpose !== 'SEARCH_REFERENCE') {
      throw DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден');
    }
    if (asset.status !== 'READY') {
      throw DomainError.validation('MEDIA_NOT_READY', 'Файл ещё не обработан');
    }
    const full = asset.derivatives.find((derivative) => derivative.kind === 'full');
    if (!full) {
      throw new Error(`MEDIA_DERIVATIVE_MISSING: ${asset.id}`);
    }
    const object = await this.storage.get(full.storageKey);
    return {
      id: asset.id,
      body: object.body,
      width: full.width,
      height: full.height,
      mimeType: asset.mimeType,
      sizeBytes: full.sizeBytes,
    };
  }

  /**
   * Удаление приватного файла референса (этап 5.2): идемпотентно и без проверки
   * использований — владелец референса проверен в `search`, а файл живёт ровно
   * столько же, сколько строка `ai.ImageReference`.
   */
  async deleteReference(mediaId: string): Promise<void> {
    const asset = await this.media.findById(mediaId);
    if (!asset || asset.purpose !== 'SEARCH_REFERENCE' || asset.status === 'DELETED') {
      return;
    }
    await this.deleteObjects(asset);
    await this.media.markDeleted(mediaId);
  }

  /**
   * Привязка файла к референсу (этап 5.2): пока референс жив, файл не считается
   * осиротевшим и не удаляется `MediaCleanupWorker` раньше TTL.
   */
  async syncReferenceMedia(
    ownerUserId: string,
    referenceId: string,
    mediaIds: readonly string[],
  ): Promise<void> {
    await this.media.syncUsages(ownerUserId, 'SEARCH_REFERENCE', referenceId, [...new Set(mediaIds)]);
  }

  /** Снять привязку файла к референсу: вызывается при удалении референса. */
  async detachReferenceMedia(referenceId: string): Promise<void> {
    await this.media.deleteUsagesForOwner('SEARCH_REFERENCE', referenceId);
  }

  /**
   * Публичные URL готовых файлов. `catalog` не читает `media.*` (MVP §4),
   * поэтому URL приходят через этот метод. Возвращаем все три проекции:
   * `full` — карточка товара, `card`/`thumb` — сетка и миниатюры.
   */
  async getPublicUrls(mediaIds: readonly string[]): Promise<Map<string, MediaPublicUrls>> {
    const result = new Map<string, MediaPublicUrls>();
    if (mediaIds.length === 0) {
      return result;
    }

    for (const asset of await this.media.findByIds(mediaIds)) {
      if (asset.status !== 'READY') {
        continue;
      }
      const full = asset.derivatives.find((derivative) => derivative.kind === 'full');
      if (!full) {
        continue;
      }
      const urlOf = (kind: MediaDerivativeKind): string => {
        const derivative = asset.derivatives.find((item) => item.kind === kind) ?? full;
        return this.storage.publicUrl(derivative.storageKey);
      };
      result.set(asset.id, {
        full: urlOf('full'),
        card: urlOf('card'),
        thumb: urlOf('thumb'),
      });
    }
    return result;
  }

  /**
   * Размеры и хеш готовых файлов (этап 2.2): автопроверка карточки в `catalog` не читает
   * `media.*` напрямую (MVP §4). Файлы не в статусе `READY` в ответ не попадают.
   */
  async getImageFacts(mediaIds: readonly string[]): Promise<Map<string, MediaImageFacts>> {
    const result = new Map<string, MediaImageFacts>();
    if (mediaIds.length === 0) {
      return result;
    }
    for (const asset of await this.media.findByIds(mediaIds)) {
      if (asset.status !== 'READY' || asset.width === null || asset.height === null) {
        continue;
      }
      result.set(asset.id, {
        width: asset.width,
        height: asset.height,
        checksumSha256: asset.checksumSha256,
      });
    }
    return result;
  }

  /**
   * Синхронизация галереи товара. `catalog` вызывает после сохранения товара:
   * `media` не знает о товарах, но хранит ссылки использования в своей схеме.
   */
  async syncProductMedia(
    ownerUserId: string,
    productId: string,
    mediaIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];
    await this.assertAttachable(ownerUserId, unique);
    await this.media.syncUsages(ownerUserId, 'PRODUCT', productId, unique);
  }

  /** Снять все использования товара: вызывается при удалении товара. */
  async detachProductMedia(productId: string): Promise<void> {
    await this.media.deleteUsagesForOwner('PRODUCT', productId);
  }

  /**
   * Синхронизация логотипа и обложки бренда: `shops` вызывает после сохранения
   * магазина, иначе воркер удалит файлы как осиротевшие.
   */
  async syncShopMedia(
    ownerUserId: string,
    shopId: string,
    mediaIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];
    await this.assertAttachable(ownerUserId, unique);
    await this.media.syncUsages(ownerUserId, 'SHOP', shopId, unique);
  }

  /**
   * Синхронизация портфолио заявки бренда (этап 3.1): `shops` вызывает после подачи,
   * иначе воркер удалит файлы как осиротевшие.
   */
  async syncApplicationMedia(
    ownerUserId: string,
    applicationId: string,
    mediaIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];
    await this.assertAttachable(ownerUserId, unique);
    await this.media.syncUsages(ownerUserId, 'APPLICATION', applicationId, unique);
  }

  /** Снять все использования заявки: вызывается при отзыве и удалении заявки. */
  async detachApplicationMedia(applicationId: string): Promise<void> {
    await this.media.deleteUsagesForOwner('APPLICATION', applicationId);
  }

  /** Удаление файла продавцом. Привязанный к товару файл удалять нельзя. */
  async delete(ownerUserId: string, mediaId: string): Promise<void> {
    this.requireBucket();

    const asset = await this.media.findById(mediaId);
    if (!asset || asset.ownerUserId !== ownerUserId || asset.purpose !== 'PRODUCT') {
      throw DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден');
    }
    if (asset.status === 'DELETED') {
      return;
    }
    if ((await this.media.countUsages(mediaId)) > 0) {
      throw DomainError.conflict('MEDIA_IN_USE', 'Файл используется');
    }

    await this.deleteObjects(asset);
    await this.media.markDeleted(mediaId);
  }

  /**
   * Очистка незавершённых и осиротевших файлов. Читает только схему `media`;
   * вызывается воркером модуля.
   */
  async cleanupOrphans(input: {
    readonly pendingBefore: Date;
    readonly readyBefore: Date;
    readonly limit: number;
  }): Promise<{ readonly pending: number; readonly ready: number }> {
    this.requireBucket();
    const pendingIds = await this.media.findPendingCleanupIds(input.pendingBefore, input.limit);
    const readyIds = await this.media.findOrphanReadyIds(input.readyBefore, input.limit);

    let pending = 0;
    for (const id of pendingIds) {
      const asset = await this.media.findById(id);
      if (!asset) {
        continue;
      }
      await this.deleteObjects(asset);
      await this.media.markDeleted(id);
      pending += 1;
    }

    let ready = 0;
    for (const id of readyIds) {
      const asset = await this.media.findById(id);
      if (!asset) {
        continue;
      }
      // Повторная проверка: файл мог привязать товар между выборкой и удалением.
      if ((await this.media.countUsages(id)) > 0) {
        continue;
      }
      await this.deleteObjects(asset);
      await this.media.markDeleted(id);
      ready += 1;
    }

    return { pending, ready };
  }

  private async deleteObjects(asset: MediaAsset): Promise<void> {
    const keys = [
      asset.storageKey,
      ...asset.derivatives.map((derivative) => derivative.storageKey),
    ];
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.warn(`Не удалось удалить объект ${key}: ${String(error)}`);
      }
    }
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

  /** Бакет записи: в локальном режиме — `local`, иначе имя S3-бакета. */
  private requireBucket(): string {
    if (!this.config.isMediaConfigured) {
      throw new DomainError(
        'MEDIA_UNAVAILABLE',
        'Загрузка файлов не настроена: нет хранилища',
        undefined,
        503,
      );
    }
    if (this.config.mediaStorage === 'local') {
      return 'local';
    }
    return this.config.S3_BUCKET ?? 'local';
  }
}

function toCompletedReference(asset: MediaAsset): CompletedReferenceMedia {
  const full = asset.derivatives.find((derivative) => derivative.kind === 'full');
  if (!full) {
    throw new Error(`MEDIA_DERIVATIVE_MISSING: ${asset.id}`);
  }
  return {
    id: asset.id,
    status: 'READY',
    width: asset.width ?? full.width,
    height: asset.height ?? full.height,
  };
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
