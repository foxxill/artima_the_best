export interface ImageModerationInput {
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly mimeType: string;
}

export type ImageModerationReason = 'TOO_SMALL' | 'ASPECT_RATIO' | 'UNSUPPORTED_FORMAT';

export type ImageModerationVerdict =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: ImageModerationReason };

/**
 * Проверка изображения до показа выдачи (`AI-F05`, PRODUCT_MAP §6.4, этап 5.2).
 * Сейчас это заглушка `ST-12`: формат, размеры и пропорции; ML-детект
 * недопустимого контента появится с сервисом модерации (`D-09`).
 */
export abstract class ImageModerationPort {
  abstract check(input: ImageModerationInput): Promise<ImageModerationVerdict>;
}
