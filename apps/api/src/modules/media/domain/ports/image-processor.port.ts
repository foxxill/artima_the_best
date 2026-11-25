import type { MediaDerivativeKind } from '../media.entity.js';

export interface ProcessedVariant {
  readonly kind: MediaDerivativeKind;
  readonly body: Buffer;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
}

/**
 * Результат нормализации: реальный формат определён по содержимому, метаданные
 * (EXIF, полиглоты) сняты перекодированием в webp.
 */
export interface ProcessedImage {
  readonly mimeType: 'image/webp';
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly checksumSha256: string;
  readonly variants: readonly ProcessedVariant[];
}

export abstract class ImageProcessor {
  abstract process(input: Buffer): Promise<ProcessedImage>;
}
