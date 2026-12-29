/**
 * Признаки изображения (`AI-03`, PRODUCT_MAP §6.2, этап 5.2): то, что видно на
 * фото без ML — доминирующий цвет, тон, насыщенность и ориентация кадра.
 * Каждый признак показывается чипом с пометкой «предположительно»: лица и
 * личности не распознаются, материал по фото не угадывается.
 */
export interface ImageAnalysis {
  readonly width: number;
  readonly height: number;
  /** Средний цвет кадра: 0…255 на канал. */
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  /** Средняя яркость 0…1 (перцептивная luma). */
  readonly brightness: number;
  /** Средняя насыщенность 0…1. */
  readonly saturation: number;
}

/** Чип признака: та же форма, что у чипов запроса (`AI-F04`), плюс пометка «предположительно». */
export interface ImageFeature {
  readonly code: string;
  readonly name: string;
  readonly value: string;
  readonly slug: string;
  readonly confidence: number;
}

export interface ImageDescription {
  readonly features: readonly ImageFeature[];
  /** Описание для эмбеддинга: «синий тёмный вертикальный предмет». */
  readonly text: string;
  /** Короткий запрос для FTS-фолбэка, когда вектор недоступен: «синий». */
  readonly fallbackQuery: string;
}

interface NamedValue {
  readonly slug: string;
  readonly value: string;
}

const COLORS: Readonly<Record<string, NamedValue>> = {
  krasnyj: { slug: 'krasnyj', value: 'Красный' },
  oranzhevyj: { slug: 'oranzhevyj', value: 'Оранжевый' },
  zheltyj: { slug: 'zheltyj', value: 'Жёлтый' },
  zelenyj: { slug: 'zelenyj', value: 'Зелёный' },
  goluboj: { slug: 'goluboj', value: 'Голубой' },
  sinij: { slug: 'sinij', value: 'Синий' },
  fioletovyj: { slug: 'fioletovyj', value: 'Фиолетовый' },
  rozovyj: { slug: 'rozovyj', value: 'Розовый' },
  korichnevyj: { slug: 'korichnevyj', value: 'Коричневый' },
  bezhevyj: { slug: 'bezhevyj', value: 'Бежевый' },
  belyj: { slug: 'belyj', value: 'Белый' },
  seryj: { slug: 'seryj', value: 'Серый' },
  chernyj: { slug: 'chernyj', value: 'Чёрный' },
};

const TONES: Readonly<Record<string, NamedValue>> = {
  temnyj: { slug: 'temnyj', value: 'Тёмный' },
  srednij: { slug: 'srednij', value: 'Средний тон' },
  svetlyj: { slug: 'svetlyj', value: 'Светлый' },
};

const SATURATIONS: Readonly<Record<string, NamedValue>> = {
  priglushennyj: { slug: 'priglushennyj', value: 'Приглушённый' },
  umerennyj: { slug: 'umerennyj', value: 'Умеренный' },
  yarkij: { slug: 'yarkij', value: 'Яркий' },
};

const SHAPES: Readonly<Record<string, NamedValue>> = {
  vertikalnyj: { slug: 'vertikalnyj', value: 'Вертикальный' },
  kvadratnyj: { slug: 'kvadratnyj', value: 'Квадратный' },
  gorizontalnyj: { slug: 'gorizontalnyj', value: 'Горизонтальный' },
};

/** Уверенность признаков: это эвристика по пикселям, а не распознавание модели. */
const FEATURE_CONFIDENCE = 0.55;

/** Описание кадра: чипы признаков и текст для эмбеддинга/фолбэка. */
export function describeImage(analysis: ImageAnalysis): ImageDescription {
  const color = COLORS[colorSlug(analysis)] ?? COLORS.seryj!;
  const tone = TONES[toneSlug(analysis.brightness)] ?? TONES.srednij!;
  const saturation = SATURATIONS[saturationSlug(analysis.saturation)] ?? SATURATIONS.umerennyj!;
  const shape = SHAPES[shapeSlug(analysis.width, analysis.height)] ?? SHAPES.kvadratnyj!;

  const features: ImageFeature[] = [
    { code: 'color', name: 'Цвет', ...color, confidence: FEATURE_CONFIDENCE },
    { code: 'tone', name: 'Тон', ...tone, confidence: FEATURE_CONFIDENCE },
    { code: 'saturation', name: 'Насыщенность', ...saturation, confidence: FEATURE_CONFIDENCE },
    { code: 'shape', name: 'Форма кадра', ...shape, confidence: FEATURE_CONFIDENCE },
  ];

  return {
    features,
    text: `${color.value} ${tone.value} ${shape.value} предмет`.toLowerCase(),
    fallbackQuery: color.value.toLowerCase(),
  };
}

/** Текст запроса по сохранённым признакам: нужен `GET /api/search/image/:refId`. */
export function featuresToQuery(features: readonly ImageFeature[]): string {
  const values = features.map((feature) => feature.value.toLowerCase());
  return values.length > 0 ? `${values.join(' ')} предмет` : '';
}

/** Цвет по среднему RGB: серые и почти чёрные/белые кадры различаются по яркости. */
export function colorSlug(analysis: ImageAnalysis): string {
  const { red, green, blue, brightness, saturation } = analysis;
  if (saturation < 0.12) {
    if (brightness < 0.2) {
      return 'chernyj';
    }
    if (brightness > 0.85) {
      return 'belyj';
    }
    return 'seryj';
  }

  const hue = hueOf(red, green, blue);
  // Тёмный оранжевый — это коричневый, светлый и бледный — бежевый.
  if (hue >= 15 && hue < 50) {
    if (brightness < 0.35) {
      return 'korichnevyj';
    }
    if (saturation < 0.35 && brightness > 0.7) {
      return 'bezhevyj';
    }
  }
  if (hue < 15 || hue >= 345) {
    return 'krasnyj';
  }
  if (hue < 50) {
    return 'oranzhevyj';
  }
  if (hue < 70) {
    return 'zheltyj';
  }
  if (hue < 160) {
    return 'zelenyj';
  }
  if (hue < 200) {
    return 'goluboj';
  }
  if (hue < 260) {
    return 'sinij';
  }
  if (hue < 290) {
    return 'fioletovyj';
  }
  return 'rozovyj';
}

export function toneSlug(brightness: number): string {
  if (brightness < 0.3) {
    return 'temnyj';
  }
  return brightness > 0.7 ? 'svetlyj' : 'srednij';
}

export function saturationSlug(saturation: number): string {
  if (saturation < 0.2) {
    return 'priglushennyj';
  }
  return saturation > 0.5 ? 'yarkij' : 'umerennyj';
}

export function shapeSlug(width: number, height: number): string {
  if (height <= 0 || width <= 0) {
    return 'kvadratnyj';
  }
  const ratio = width / height;
  if (ratio > 1.15) {
    return 'gorizontalnyj';
  }
  return ratio < 0.87 ? 'vertikalnyj' : 'kvadratnyj';
}

/** Тон в градусах 0…360 по модели HSL. */
function hueOf(red: number, green: number, blue: number): number {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta === 0) {
    return 0;
  }
  let hue: number;
  if (max === r) {
    hue = ((g - b) / delta) % 6;
  } else if (max === g) {
    hue = (b - r) / delta + 2;
  } else {
    hue = (r - g) / delta + 4;
  }
  const degrees = hue * 60;
  return degrees < 0 ? degrees + 360 : degrees;
}
