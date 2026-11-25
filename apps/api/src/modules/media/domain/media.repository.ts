import type {
  MediaAsset,
  MediaDerivativeKind,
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
}
