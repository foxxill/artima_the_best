import type {
  MediaAsset,
  MediaDerivativeKind,
  MediaOwnerType,
  MediaPurpose,
} from './media.entity.js';

export interface CreatePendingMediaData {
  readonly ownerUserId: string;
  readonly purpose: MediaPurpose;
  readonly bucket: string;
  readonly storageKey: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

export interface MediaDerivativeData {
  readonly kind: MediaDerivativeKind;
  readonly storageKey: string;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
}

export interface FinalizeMediaData {
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly checksumSha256: string;
  readonly derivatives: readonly MediaDerivativeData[];
}

export abstract class MediaRepository {
  abstract createPending(data: CreatePendingMediaData): Promise<MediaAsset>;
  abstract findById(id: string): Promise<MediaAsset | null>;
  abstract findByIds(ids: readonly string[]): Promise<MediaAsset[]>;

  /** `READY` + производные пишутся одной транзакцией, чтобы не было половины файла. */
  abstract markReady(id: string, data: FinalizeMediaData): Promise<MediaAsset>;
  abstract markFailed(id: string): Promise<void>;
  abstract markDeleted(id: string): Promise<void>;

  /**
   * Полная синхронизация использований файла для владельца: пришедшие
   * добавляются, отсутствующие удаляются. Транзакция только внутри `media`.
   */
  abstract syncUsages(
    ownerUserId: string,
    ownerType: MediaOwnerType,
    ownerId: string,
    mediaIds: readonly string[],
  ): Promise<void>;

  /** Удалить все использования владельца (например, при удалении товара). */
  abstract deleteUsagesForOwner(ownerType: MediaOwnerType, ownerId: string): Promise<void>;

  /** Сколько владельцев ссылаются на файл. Удаление разрешено только при `0`. */
  abstract countUsages(mediaId: string): Promise<number>;

  /** `PENDING/UPLOADED/FAILED` старше cutoff: их можно удалить как незавершённые. */
  abstract findPendingCleanupIds(before: Date, limit: number): Promise<string[]>;

  /** `READY` старше cutoff без единого `MediaUsage`: «осиротевшие» файлы. */
  abstract findOrphanReadyIds(before: Date, limit: number): Promise<string[]>;
}
