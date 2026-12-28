import type {
  ShopBlock,
  ShopBlockInput,
  ShopBlockRevision,
  ShopRevisionKind,
  ShopRevisionPayload,
  ShopRevisionStatus,
} from './space.js';

/** Правка на модерацию: активная правка одного вида у бренда одна. */
export interface PendingRevisionInput {
  readonly shopId: string;
  readonly blockId: string | null;
  readonly kind: ShopRevisionKind;
  readonly payload: ShopRevisionPayload;
}

/** Решение по существенной правке (`STF-10`). */
export interface RevisionDecisionInput {
  readonly status: Exclude<ShopRevisionStatus, 'PENDING'>;
  readonly reason: string | null;
  readonly reviewedByUserId: string;
  readonly reviewedAt: Date;
}

export abstract class ShopSpaceRepository {
  /** Все блоки бренда в порядке показа: черновики и опубликованные. */
  abstract listBlocks(shopId: string): Promise<ShopBlock[]>;

  /** Только опубликованные блоки: их видит витрина. */
  abstract listPublishedBlocks(shopId: string): Promise<ShopBlock[]>;

  /**
   * Полная замена набора блоков: порядок — индекс массива, `isPublished`
   * сохраняется у существующих блоков, новый блок — черновик.
   */
  abstract replaceBlocks(shopId: string, blocks: readonly ShopBlockInput[]): Promise<ShopBlock[]>;

  /** Публикация всех блоков бренда (`POST /api/studio/space/publish`). */
  abstract publishBlocks(shopId: string): Promise<ShopBlock[]>;

  /** Файлы `media` всех блоков: нужны синхронизации `MediaUsage`. */
  abstract listBlockMediaIds(shopId: string): Promise<string[]>;

  /** Правки бренда: по умолчанию все, новые первыми. */
  abstract listRevisions(shopId: string, status?: ShopRevisionStatus): Promise<ShopBlockRevision[]>;

  abstract findRevision(shopId: string, revisionId: string): Promise<ShopBlockRevision | null>;

  /** Создаёт или заменяет активную (`PENDING`) правку того же вида. */
  abstract upsertPendingRevision(input: PendingRevisionInput): Promise<ShopBlockRevision>;

  abstract decideRevision(
    revisionId: string,
    input: RevisionDecisionInput,
  ): Promise<ShopBlockRevision>;
}
