import type { ImageAnalysis } from '../image-features.js';
import type { ImageCrop } from '../image-reference.entity.js';

export interface ImageAnalyzerInput {
  /** Нормализованный webp из `media` (EXIF уже снят перекодированием). */
  readonly body: Buffer;
  /** Область интереса: если задана, анализ идёт только по вырезанному фрагменту. */
  readonly crop?: ImageCrop;
}

/**
 * Анализ изображения (этап 5.2, `AI-03`): из пикселей достаются только
 * агрегаты (средний цвет, яркость, насыщенность). Лица и личности не
 * распознаются — порт не получает и не хранит биометрию.
 */
export abstract class ImageAnalyzer {
  abstract analyze(input: ImageAnalyzerInput): Promise<ImageAnalysis>;
}
