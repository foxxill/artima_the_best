import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { SharpImageProcessor } from './sharp-image-processor.js';

const processor = new SharpImageProcessor();

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .png()
    .toBuffer();
}

describe('SharpImageProcessor', () => {
  it('перекодирует в webp и делает три производные с ограничением размера', async () => {
    const processed = await processor.process(await png(2400, 1200));

    expect(processed.mimeType).toBe('image/webp');
    expect(processed.width).toBe(2000);
    expect(processed.height).toBe(1000);
    expect(processed.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(processed.variants.map((variant) => variant.kind)).toEqual([
      'full',
      'card',
      'thumb',
    ]);

    const byKind = new Map(processed.variants.map((variant) => [variant.kind, variant]));
    expect(byKind.get('full')?.width).toBe(2000);
    expect(byKind.get('card')?.width).toBe(800);
    expect(byKind.get('thumb')?.width).toBe(320);

    for (const variant of processed.variants) {
      // RIFF....WEBP — контейнер webp: значит EXIF и исходный формат действительно сняты.
      expect(variant.body.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(variant.body.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
  });

  it('не увеличивает маленькое изображение', async () => {
    const processed = await processor.process(await png(100, 80));

    expect(processed.width).toBe(100);
    expect(processed.height).toBe(80);
    expect(processed.variants.every((variant) => variant.width === 100)).toBe(true);
  });

  it('отклоняет SVG: он не перекодируется и может содержать скрипты', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    );

    await expect(processor.process(svg)).rejects.toMatchObject({
      code: 'MEDIA_INVALID_IMAGE',
      httpStatus: 422,
    });
  });

  it('отклоняет файл, который не является изображением', async () => {
    await expect(processor.process(Buffer.from('definitely not an image'))).rejects.toMatchObject({
      code: 'MEDIA_INVALID_IMAGE',
    });
  });
});
