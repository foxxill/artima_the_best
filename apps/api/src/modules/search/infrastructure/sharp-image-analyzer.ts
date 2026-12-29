import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { ImageAnalysis } from '../domain/image-features.js';
import { ImageAnalyzer, type ImageAnalyzerInput } from '../domain/ports/image-analyzer.port.js';

/** 40 Мп: тот же предел, что у `media`, — защита от decompression bomb. */
const MAX_INPUT_PIXELS = 40_000_000;
/** Кадр уменьшается до 32×32: средние по пикселям от этого не меняются. */
const SAMPLE_SIZE = 32;

/**
 * Анализ изображения через `sharp` (этап 5.2, `AI-03`): средний цвет, яркость
 * и насыщенность по уменьшенной копии. Никаких моделей и биометрии — только
 * агрегаты пикселей; EXIF к этому моменту уже снят перекодированием в `media`.
 */
@Injectable()
export class SharpImageAnalyzer extends ImageAnalyzer {
  async analyze(input: ImageAnalyzerInput): Promise<ImageAnalysis> {
    try {
      const source = sharp(input.body, { limitInputPixels: MAX_INPUT_PIXELS });
      const metadata = await source.metadata();
      const width = metadata.width ?? 0;
      const height = metadata.height ?? 0;
      if (width <= 0 || height <= 0) {
        throw rejected();
      }

      let pipeline = sharp(input.body, { limitInputPixels: MAX_INPUT_PIXELS });
      let frameWidth = width;
      let frameHeight = height;
      if (input.crop) {
        const region = toPixels(input.crop, width, height);
        pipeline = pipeline.extract(region);
        frameWidth = region.width;
        frameHeight = region.height;
      }

      const { data, info } = await pipeline
        .resize({ width: SAMPLE_SIZE, height: SAMPLE_SIZE, fit: 'inside' })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      return average(data, info.width, info.height, frameWidth, frameHeight);
    } catch (error) {
      if (error instanceof DomainError) {
        throw error;
      }
      throw rejected();
    }
  }
}

interface PixelRegion {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Доли кадра 0…1 → пиксели; область всегда внутри изображения и не пустая. */
function toPixels(
  crop: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  imageWidth: number,
  imageHeight: number,
): PixelRegion {
  const left = clamp(Math.round(crop.x * imageWidth), 0, imageWidth - 1);
  const top = clamp(Math.round(crop.y * imageHeight), 0, imageHeight - 1);
  const width = clamp(Math.round(crop.width * imageWidth), 1, imageWidth - left);
  const height = clamp(Math.round(crop.height * imageHeight), 1, imageHeight - top);
  return { left, top, width, height };
}

function average(
  data: Buffer,
  sampleWidth: number,
  sampleHeight: number,
  frameWidth: number,
  frameHeight: number,
): ImageAnalysis {
  const pixels = sampleWidth * sampleHeight;
  if (pixels <= 0) {
    throw rejected();
  }
  let red = 0;
  let green = 0;
  let blue = 0;
  let brightness = 0;
  let saturation = 0;

  for (let index = 0; index < pixels; index += 1) {
    const offset = index * 3;
    const r = data[offset] ?? 0;
    const g = data[offset + 1] ?? 0;
    const b = data[offset + 2] ?? 0;
    red += r;
    green += g;
    blue += b;
    brightness += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    saturation += max === 0 ? 0 : (max - min) / max;
  }

  return {
    width: frameWidth,
    height: frameHeight,
    red: red / pixels,
    green: green / pixels,
    blue: blue / pixels,
    brightness: brightness / pixels,
    saturation: saturation / pixels,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function rejected(): DomainError {
  return DomainError.validation(
    'IMAGE_REJECTED',
    'Не удалось обработать изображение. Попробуйте другое фото.',
  );
}
