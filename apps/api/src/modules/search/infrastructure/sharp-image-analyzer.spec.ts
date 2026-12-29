import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { SharpImageAnalyzer } from './sharp-image-analyzer.js';

async function solid(
  width: number,
  height: number,
  color: { readonly r: number; readonly g: number; readonly b: number },
): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } })
    .webp()
    .toBuffer();
}

describe('SharpImageAnalyzer', () => {
  const analyzer = new SharpImageAnalyzer();

  it('считает средний цвет, яркость, насыщенность и сохраняет размеры кадра', async () => {
    const analysis = await analyzer.analyze({
      body: await solid(100, 200, { r: 30, g: 90, b: 200 }),
    });

    expect(analysis.width).toBe(100);
    expect(analysis.height).toBe(200);
    expect(analysis.blue).toBeGreaterThan(analysis.red);
    expect(analysis.saturation).toBeGreaterThan(0.5);
    expect(analysis.brightness).toBeGreaterThan(0);
    expect(analysis.brightness).toBeLessThan(1);
  });

  it('кадрирование меняет область анализа', async () => {
    const left = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 0, g: 0, b: 255 } },
    })
      .png()
      .toBuffer();
    const right = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    const composed = await sharp({
      create: { width: 200, height: 100, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .composite([
        { input: left, left: 0, top: 0 },
        { input: right, left: 100, top: 0 },
      ])
      .png()
      .toBuffer();

    const whole = await analyzer.analyze({ body: composed });
    expect(whole.red).toBeGreaterThan(100);
    expect(whole.blue).toBeGreaterThan(100);

    const cropped = await analyzer.analyze({
      body: composed,
      crop: { x: 0.5, y: 0, width: 0.5, height: 1 },
    });
    expect(cropped.width).toBe(100);
    expect(cropped.red).toBeGreaterThan(200);
    expect(cropped.blue).toBeLessThan(50);
  });

  it('битые байты — 422 IMAGE_REJECTED', async () => {
    await expect(analyzer.analyze({ body: Buffer.from('not an image') })).rejects.toMatchObject({
      code: 'IMAGE_REJECTED',
      httpStatus: 422,
    });
  });
});
