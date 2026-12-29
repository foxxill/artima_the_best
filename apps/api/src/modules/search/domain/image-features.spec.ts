import { describe, expect, it } from 'vitest';
import {
  colorSlug,
  describeImage,
  featuresToQuery,
  saturationSlug,
  shapeSlug,
  toneSlug,
  type ImageAnalysis,
} from './image-features.js';

function analysis(overrides: Partial<ImageAnalysis> = {}): ImageAnalysis {
  return {
    width: 800,
    height: 600,
    red: 30,
    green: 90,
    blue: 200,
    brightness: 0.2,
    saturation: 0.85,
    ...overrides,
  };
}

describe('image-features', () => {
  it('называет цвет по среднему RGB: синий, серый, чёрный, белый, коричневый', () => {
    expect(colorSlug(analysis())).toBe('sinij');
    expect(colorSlug(analysis({ red: 128, green: 128, blue: 128, saturation: 0.02 }))).toBe('seryj');
    expect(
      colorSlug(analysis({ red: 10, green: 10, blue: 10, brightness: 0.05, saturation: 0.05 })),
    ).toBe('chernyj');
    expect(
      colorSlug(analysis({ red: 250, green: 250, blue: 250, brightness: 0.98, saturation: 0.02 })),
    ).toBe('belyj');
    // Тёмный оранжевый — коричневый, а не оранжевый.
    expect(
      colorSlug(analysis({ red: 120, green: 70, blue: 30, brightness: 0.3, saturation: 0.75 })),
    ).toBe('korichnevyj');
  });

  it('тон, насыщенность и форма кадра различаются по порогам', () => {
    expect(toneSlug(0.1)).toBe('temnyj');
    expect(toneSlug(0.5)).toBe('srednij');
    expect(toneSlug(0.9)).toBe('svetlyj');
    expect(saturationSlug(0.1)).toBe('priglushennyj');
    expect(saturationSlug(0.35)).toBe('umerennyj');
    expect(saturationSlug(0.8)).toBe('yarkij');
    expect(shapeSlug(600, 800)).toBe('vertikalnyj');
    expect(shapeSlug(800, 600)).toBe('gorizontalnyj');
    expect(shapeSlug(600, 600)).toBe('kvadratnyj');
  });

  it('описание даёт четыре чипа «предположительно» и текст для эмбеддинга', () => {
    const description = describeImage(analysis());

    expect(description.features.map((feature) => feature.code)).toEqual([
      'color',
      'tone',
      'saturation',
      'shape',
    ]);
    expect(description.features[0]).toMatchObject({
      code: 'color',
      name: 'Цвет',
      value: 'Синий',
      slug: 'sinij',
    });
    expect(description.features.every((feature) => feature.confidence > 0)).toBe(true);
    expect(description.text).toBe('синий тёмный горизонтальный предмет');
    expect(description.fallbackQuery).toBe('синий');
  });

  it('текст запроса по сохранённым признакам восстанавливается', () => {
    const description = describeImage(analysis());

    expect(featuresToQuery(description.features)).toBe(
      'синий тёмный яркий горизонтальный предмет',
    );
    expect(featuresToQuery([])).toBe('');
  });
});
