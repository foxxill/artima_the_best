import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { MediaDerivativeKind } from '../domain/media.entity.js';
import {
  ImageProcessor,
  type ProcessedImage,
  type ProcessedVariant,
} from '../domain/ports/image-processor.port.js';

/** 40 Мп: с запасом для фото 6000×6000 и защита от decompression bomb. */
const MAX_INPUT_PIXELS = 40_000_000;

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif']);

const VARIANTS = [
  { kind: 'full', maxSize: 2000, quality: 82 },
  { kind: 'card', maxSize: 800, quality: 80 },
  { kind: 'thumb', maxSize: 320, quality: 78 },
] as const satisfies ReadonlyArray<{
  kind: MediaDerivativeKind;
  maxSize: number;
  quality: number;
}>;

/**
 * `sharp` — единственное место, где файл превращается в изображение. Формат
 * определяется по содержимому; перекодирование в webp снимает EXIF и полиглоты.
 */
@Injectable()
export class SharpImageProcessor extends ImageProcessor {
  async process(input: Buffer): Promise<ProcessedImage> {
    const metadata = await readMetadata(input);
    const format = metadata.format;
    if (!format || !ALLOWED_FORMATS.has(format)) {
      throw invalidImage('Поддерживаются JPEG, PNG, WebP и AVIF');
    }
    if (!metadata.width || !metadata.height) {
      throw invalidImage('Не удалось определить размеры изображения');
    }

    const variants: ProcessedVariant[] = [];
    for (const variant of VARIANTS) {
      variants.push(await renderVariant(input, variant));
    }

    const full = variants.find((variant) => variant.kind === 'full');
    if (!full) {
      throw new Error('MEDIA_VARIANTS_MISCONFIGURED');
    }

    return {
      mimeType: 'image/webp',
      width: full.width,
      height: full.height,
      sizeBytes: full.sizeBytes,
      checksumSha256: createHash('sha256').update(full.body).digest('hex'),
      variants,
    };
  }
}

async function readMetadata(input: Buffer): Promise<{
  readonly format?: string;
  readonly width?: number;
  readonly height?: number;
}> {
  try {
    return await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw invalidImage('Не удалось прочитать изображение');
  }
}

async function renderVariant(
  input: Buffer,
  variant: (typeof VARIANTS)[number],
): Promise<ProcessedVariant> {
  try {
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({
        width: variant.maxSize,
        height: variant.maxSize,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: variant.quality })
      .toBuffer({ resolveWithObject: true });

    return {
      kind: variant.kind,
      body: data,
      width: info.width,
      height: info.height,
      sizeBytes: info.size,
    };
  } catch {
    throw invalidImage('Изображение повреждено');
  }
}

function invalidImage(message: string): DomainError {
  return DomainError.validation('MEDIA_INVALID_IMAGE', message);
}
