import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

/** Типы блоков Brand Space (этап 4.4, `STU-04`): один блок каждого типа на бренд. */
export const SHOP_BLOCK_TYPES = [
  'COVER',
  'LOGO',
  'STORY',
  'PROCESS',
  'TEAM',
  'WORKSHOP',
  'MATERIALS',
  'LINKS',
  'LOOKBOOK',
] as const;

export type ShopBlockType = (typeof SHOP_BLOCK_TYPES)[number];

/** Блоки раздела «О бренде и процессе» (`PUB-10`): всё, кроме обложки и лого. */
export const ABOUT_BLOCK_TYPES: readonly ShopBlockType[] = [
  'STORY',
  'PROCESS',
  'TEAM',
  'WORKSHOP',
  'MATERIALS',
  'LINKS',
  'LOOKBOOK',
];

/** Существенные поля Brand Space (`STF-10`): только они идут на модерацию. */
export const SHOP_REVISION_KINDS = ['NAME', 'LOGO', 'LEGAL'] as const;
export type ShopRevisionKind = (typeof SHOP_REVISION_KINDS)[number];

export const SHOP_REVISION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type ShopRevisionStatus = (typeof SHOP_REVISION_STATUSES)[number];

/** Внешняя ссылка блока `LINKS` (`BRD-07`): помечается на витрине как внешняя. */
export interface ShopBlockLink {
  readonly url: string;
  readonly label: string;
}

/**
 * Доп. данные блока: цвета текста и подложки обложки (`COVER`), внешние ссылки
 * (`LINKS`), alt-тексты медиа по порядку `mediaIds`.
 */
export interface ShopBlockContent {
  readonly textColor?: string;
  readonly overlayColor?: string;
  readonly links?: readonly ShopBlockLink[];
  readonly alts?: readonly string[];
}

export interface ShopBlock {
  readonly id: string;
  readonly shopId: string;
  readonly type: ShopBlockType;
  readonly position: number;
  readonly title: string | null;
  readonly body: string | null;
  readonly mediaIds: readonly string[];
  readonly content: ShopBlockContent | null;
  readonly isPublished: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Блок в том виде, в каком его сохраняет редактор: порядок задаёт индекс массива. */
export interface ShopBlockInput {
  readonly type: ShopBlockType;
  readonly title: string | null;
  readonly body: string | null;
  readonly mediaIds: readonly string[];
  readonly content: ShopBlockContent | null;
}

/** Медиа блока с публичными адресами: их отдаёт `media` по `mediaIds`. */
export interface ShopBlockMedia {
  readonly id: string;
  readonly url: string;
  readonly card: string;
  readonly thumb: string;
}

/** Блок для витрины и превью: медиа уже разрешены в адреса. */
export interface ShopBlockView {
  readonly id: string;
  readonly type: ShopBlockType;
  readonly position: number;
  readonly title: string | null;
  readonly body: string | null;
  readonly media: readonly ShopBlockMedia[];
  readonly content: ShopBlockContent | null;
  readonly isPublished: boolean;
}

/** Предлагаемые значения существенной правки (`STF-10`). */
export interface ShopRevisionPayload {
  readonly name?: string;
  readonly logoMediaId?: string;
  readonly legal?: {
    readonly entityType: string;
    readonly registrationData: string;
    readonly country: string | null;
  };
}

export interface ShopBlockRevision {
  readonly id: string;
  readonly shopId: string;
  readonly blockId: string | null;
  readonly kind: ShopRevisionKind;
  readonly payload: ShopRevisionPayload;
  readonly status: ShopRevisionStatus;
  readonly reason: string | null;
  readonly reviewedByUserId: string | null;
  readonly reviewedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Минимум полей блока для проверок доступности: подходит и сохранённый блок, и вход. */
export type ShopBlockLike = Pick<ShopBlock, 'type' | 'mediaIds' | 'content'>;

/** Предупреждение доступности Brand Space (`STU-05`): не блокирует публикацию. */
export interface SpaceWarning {
  readonly code: 'CONTRAST_TOO_LOW' | 'MISSING_ALT';
  readonly blockType: ShopBlockType;
  readonly message: string;
  readonly ratio?: number;
  readonly required?: number;
}

/** Минимальный контраст текста обложки по WCAG 2.2 AA для обычного текста. */
export const MIN_COVER_CONTRAST = 4.5;
export const DEFAULT_COVER_TEXT_COLOR = '#ffffff';
export const DEFAULT_COVER_OVERLAY_COLOR = '#111111';

/** Максимум медиа в одном блоке: совпадает с CHECK `ShopBlock_media_chk`. */
export const MAX_BLOCK_MEDIA = 12;
/** Максимум внешних ссылок в блоке `LINKS` (`BRD-07`). */
export const MAX_BLOCK_LINKS = 10;

/**
 * Прямые призывы покупать вне ARTIMA (`BRD-07`, PRODUCT_MAP §4.3): внешние ссылки
 * в «О бренде» разрешены, а призывы обходить платформу — нет.
 */
const EXTERNAL_PURCHASE_PATTERNS: readonly RegExp[] = [
  /купи(?:ть|те)?\s+(?:на|в)\s+(?:сайте|инстаграм\p{L}*|телеграм\p{L}*|директ\p{L}*|вк|vk)/iu,
  /заказ(?:ать|ывайте|ывай)?\s+(?:на|в)\s+(?:сайте|инстаграм\p{L}*|телеграм\p{L}*|директ\p{L}*|вк|vk)/iu,
  /заказ(?:ы)?\s+(?:на|в)\s+(?:сайте|директ\p{L}*|инстаграм\p{L}*|телеграм\p{L}*)/iu,
  /оплат(?:а|ить|ите|и)\s+(?:на|по)\s+(?:карт\p{L}*|сбп|реквизит\p{L}*)/iu,
  /перевод(?:ом)?\s+на\s+карт\p{L}*/iu,
  /пиши(?:те)?\s+в\s+(?:директ\p{L}*|личк\p{L}*|whatsapp|ватсап\p{L}*|телеграм\p{L}*)/iu,
  /покупк\p{L}*\s+вне\s+(?:платформ\p{L}*|artima|артимы)/iu,
  /вне\s+(?:artima|артимы)/iu,
];

/** Цвет `#RRGGBB` → каналы 0–255; `null` — не hex. */
export function parseHexColor(value: string): readonly [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) {
    return null;
  }
  const hex = match[1] as string;
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

/** Относительная яркость цвета по WCAG 2.x. */
function relativeLuminance(hex: string): number {
  const channels = parseHexColor(hex);
  if (!channels) {
    return 0;
  }
  const [r, g, b] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Контраст двух цветов `#RRGGBB` по WCAG 2.x: от 1 до 21. */
export function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Цвета обложки с дефолтами: белый текст на тёмной подложке. */
export function coverColors(content: ShopBlockContent | null): {
  readonly textColor: string;
  readonly overlayColor: string;
} {
  return {
    textColor: content?.textColor ?? DEFAULT_COVER_TEXT_COLOR,
    overlayColor: content?.overlayColor ?? DEFAULT_COVER_OVERLAY_COLOR,
  };
}

/**
 * Проверка блоков перед сохранением: тип не повторяется, контент нормализован
 * (цвета обложки, ссылки), размеры в пределах CHECK-инвариантов.
 */
export function normalizeBlocks(input: readonly ShopBlockInput[]): ShopBlockInput[] {
  const seen = new Set<ShopBlockType>();
  return input.map((block) => {
    if (seen.has(block.type)) {
      throw DomainError.validation('VALIDATION_ERROR', `Блок ${block.type} указан дважды`, {
        blockType: block.type,
      });
    }
    seen.add(block.type);
    if (block.mediaIds.length > MAX_BLOCK_MEDIA) {
      throw DomainError.validation(
        'VALIDATION_ERROR',
        `В блоке не больше ${MAX_BLOCK_MEDIA} файлов`,
        { blockType: block.type, limit: MAX_BLOCK_MEDIA },
      );
    }
    return { ...block, content: normalizeBlockContent(block.type, block.content) };
  });
}

/** Нормализация контента блока: цвета обложки и ссылки приводятся к канону. */
export function normalizeBlockContent(
  type: ShopBlockType,
  content: ShopBlockContent | null,
): ShopBlockContent | null {
  if (type === 'COVER') {
    const colors = coverColors(content);
    return {
      ...content,
      textColor: requireHexColor(colors.textColor, 'textColor'),
      overlayColor: requireHexColor(colors.overlayColor, 'overlayColor'),
    };
  }
  if (type === 'LINKS') {
    const links = (content?.links ?? []).map((link) => ({
      url: link.url.trim(),
      label: link.label.trim(),
    }));
    if (links.length > MAX_BLOCK_LINKS) {
      throw DomainError.validation(
        'VALIDATION_ERROR',
        `В блоке ссылок не больше ${MAX_BLOCK_LINKS}`,
        { blockType: type, limit: MAX_BLOCK_LINKS },
      );
    }
    return { ...content, links };
  }
  return content;
}

function requireHexColor(value: string, field: string): string {
  if (!parseHexColor(value)) {
    throw DomainError.validation('VALIDATION_ERROR', 'Цвет должен быть в формате #RRGGBB', {
      field,
    });
  }
  return value.trim().toLowerCase();
}

/**
 * Запрет прямых призывов покупать вне ARTIMA (`BRD-07`): проверяются заголовки,
 * тексты, подписи ссылок и alt-тексты блоков. Сами ссылки на сайт бренда разрешены.
 */
export function assertNoExternalPurchaseCalls(blocks: readonly ShopBlockInput[]): void {
  for (const block of blocks) {
    const texts: readonly (string | null)[] = [
      block.title,
      block.body,
      ...(block.content?.links ?? []).map((link) => link.label),
      ...(block.content?.alts ?? []),
    ];
    for (const text of texts) {
      if (text === null || text.trim().length === 0) {
        continue;
      }
      const phrase = findExternalPurchaseCall(text);
      if (phrase !== null) {
        throw DomainError.validation(
          'EXTERNAL_PURCHASE_CALL',
          'Прямые призывы покупать вне ARTIMA запрещены правилами платформы',
          { blockType: block.type, phrase },
        );
      }
    }
  }
}

/** Найденный призыв покупать вне платформы; `null` — текст чист. */
export function findExternalPurchaseCall(text: string): string | null {
  for (const pattern of EXTERNAL_PURCHASE_PATTERNS) {
    const match = pattern.exec(text);
    if (match) {
      return match[0];
    }
  }
  return null;
}

/**
 * Предупреждения доступности (`STU-05`): низкий контраст текста обложки и
 * отсутствующие alt-тексты медиа. Публикацию не блокируют.
 */
export function spaceWarnings(blocks: readonly ShopBlockLike[]): SpaceWarning[] {
  const warnings: SpaceWarning[] = [];
  for (const block of blocks) {
    if (block.type === 'COVER') {
      const colors = coverColors(block.content);
      const ratio = contrastRatio(colors.textColor, colors.overlayColor);
      if (ratio < MIN_COVER_CONTRAST) {
        warnings.push({
          code: 'CONTRAST_TOO_LOW',
          blockType: 'COVER',
          ratio: Math.round(ratio * 100) / 100,
          required: MIN_COVER_CONTRAST,
          message: `Контраст текста на обложке ${ratio.toFixed(2)}:1 — ниже ${MIN_COVER_CONTRAST}:1`,
        });
      }
    }
    if (block.mediaIds.length > 0) {
      const alts = block.content?.alts ?? [];
      const missing = block.mediaIds.filter(
        (_, index) => (alts[index] ?? '').trim().length === 0,
      ).length;
      if (missing > 0) {
        warnings.push({
          code: 'MISSING_ALT',
          blockType: block.type,
          message: `Не заполнены alt-тексты: ${missing} из ${block.mediaIds.length}`,
        });
      }
    }
  }
  return warnings;
}

/**
 * Контраст обложки — предупреждение, а не блокер (`STU-05`): без явного согласия
 * бренда сохранение отвечает `422 CONTRAST_TOO_LOW`, с `acceptContrastWarning`
 * контент сохраняется как есть.
 */
export function assertCoverContrast(blocks: readonly ShopBlockLike[], accepted: boolean): void {
  if (accepted) {
    return;
  }
  const warning = spaceWarnings(blocks).find((item) => item.code === 'CONTRAST_TOO_LOW');
  if (warning) {
    throw DomainError.validation('CONTRAST_TOO_LOW', warning.message, {
      ratio: warning.ratio,
      required: warning.required,
    });
  }
}
