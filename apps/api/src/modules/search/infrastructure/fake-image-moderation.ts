import { Injectable } from '@nestjs/common';
import {
  ImageModerationPort,
  type ImageModerationInput,
  type ImageModerationVerdict,
} from '../domain/ports/image-moderation.port.js';

/** Минимальная сторона кадра: меньше — по фото нечего искать. */
const MIN_SIDE_PX = 64;
/** Предел пропорций: панорама 8:1 и уже — не предметная фотография. */
const MAX_ASPECT_RATIO = 8;
const ALLOWED_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png', 'image/avif']);

/**
 * Заглушка проверки изображения (`ST-12`, этап 5.2): формат, минимальный размер
 * и пропорции. ML-детект недопустимого контента отсутствует — его заменит сервис
 * модерации (`D-09`), порт и ответ `422 IMAGE_REJECTED` при этом не меняются.
 */
@Injectable()
export class FakeImageModeration extends ImageModerationPort {
  async check(input: ImageModerationInput): Promise<ImageModerationVerdict> {
    if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
      return { allowed: false, reason: 'UNSUPPORTED_FORMAT' };
    }
    if (input.width < MIN_SIDE_PX || input.height < MIN_SIDE_PX) {
      return { allowed: false, reason: 'TOO_SMALL' };
    }
    const ratio = Math.max(input.width, input.height) / Math.min(input.width, input.height);
    if (ratio > MAX_ASPECT_RATIO) {
      return { allowed: false, reason: 'ASPECT_RATIO' };
    }
    return { allowed: true };
  }
}
