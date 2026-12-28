import type {
  ShopBlockContent,
  ShopBlockInput,
  ShopBlockLink,
  ShopBlockType,
  ShopBlockView,
} from '../../api/types';

/** Блок в состоянии редактора: тексты, медиа, alt-тексты, ссылки и цвета обложки. */
export interface EditableBlock {
  readonly type: ShopBlockType;
  readonly title: string;
  readonly body: string;
  readonly mediaIds: readonly string[];
  /** Превью медиа по id: сохранённые приходят с сервера, новые — из загрузки. */
  readonly mediaThumbs: Readonly<Record<string, string>>;
  readonly alts: readonly string[];
  readonly links: readonly ShopBlockLink[];
  readonly textColor: string;
  readonly overlayColor: string;
  readonly isPublished: boolean;
}

/** Порядок типов в списке добавления (`STU-04`). */
export const BLOCK_ORDER: readonly ShopBlockType[] = [
  'COVER',
  'LOGO',
  'STORY',
  'PROCESS',
  'TEAM',
  'WORKSHOP',
  'MATERIALS',
  'LINKS',
  'LOOKBOOK',
];

export const BLOCK_LABELS: Readonly<Record<ShopBlockType, string>> = {
  COVER: 'Обложка',
  LOGO: 'Логотип',
  STORY: 'История бренда',
  PROCESS: 'Процесс',
  TEAM: 'Команда',
  WORKSHOP: 'Мастерская',
  MATERIALS: 'Материалы',
  LINKS: 'Внешние ссылки',
  LOOKBOOK: 'Лукбук',
};

/** Блоки с медиа-галереей: у них есть alt-тексты. */
export const MEDIA_BLOCK_TYPES: readonly ShopBlockType[] = [
  'COVER',
  'WORKSHOP',
  'TEAM',
  'MATERIALS',
  'PROCESS',
  'LOOKBOOK',
];

export const DEFAULT_COVER_TEXT_COLOR = '#ffffff';
export const DEFAULT_COVER_OVERLAY_COLOR = '#111111';

/** Ответ редактора → состояние формы. */
export function toEditableBlocks(blocks: readonly ShopBlockView[]): EditableBlock[] {
  return blocks.map((block) => ({
    type: block.type,
    title: block.title ?? '',
    body: block.body ?? '',
    mediaIds: block.media.map((media) => media.id),
    mediaThumbs: Object.fromEntries(block.media.map((media) => [media.id, media.thumb])),
    alts: block.media.map((_, index) => block.content?.alts?.[index] ?? ''),
    links: block.content?.links ?? [],
    textColor: block.content?.textColor ?? DEFAULT_COVER_TEXT_COLOR,
    overlayColor: block.content?.overlayColor ?? DEFAULT_COVER_OVERLAY_COLOR,
    isPublished: block.isPublished,
  }));
}

/** Состояние формы → тело `PUT /api/studio/space`: пустые тексты — `null`. */
export function toBlockInputs(blocks: readonly EditableBlock[]): ShopBlockInput[] {
  return blocks.map((block) => ({
    type: block.type,
    title: block.title.trim().length > 0 ? block.title.trim() : null,
    body: block.body.trim().length > 0 ? block.body.trim() : null,
    mediaIds: block.mediaIds,
    content: blockContent(block),
  }));
}

function blockContent(block: EditableBlock): ShopBlockContent | null {
  if (block.type === 'COVER') {
    return { textColor: block.textColor, overlayColor: block.overlayColor };
  }
  if (block.type === 'LINKS') {
    const links = block.links
      .map((link) => ({ url: link.url.trim(), label: link.label.trim() }))
      .filter((link) => link.url.length > 0 && link.label.length > 0);
    return { links };
  }
  const alts = block.alts.map((alt) => alt.trim());
  return alts.some((alt) => alt.length > 0) ? { alts } : null;
}

/** Новый блок: пустые поля и цвета обложки по умолчанию. */
export function emptyBlock(type: ShopBlockType): EditableBlock {
  return {
    type,
    title: '',
    body: '',
    mediaIds: [],
    mediaThumbs: {},
    alts: [],
    links: [],
    textColor: DEFAULT_COVER_TEXT_COLOR,
    overlayColor: DEFAULT_COVER_OVERLAY_COLOR,
    isPublished: false,
  };
}

/** Типы, которых ещё нет в редакторе: один блок каждого типа на бренд. */
export function availableTypes(blocks: readonly EditableBlock[]): ShopBlockType[] {
  const used = new Set(blocks.map((block) => block.type));
  return BLOCK_ORDER.filter((type) => !used.has(type));
}

/** Перестановка блока на шаг вверх (`-1`) или вниз (`+1`). */
export function moveBlock(
  blocks: readonly EditableBlock[],
  index: number,
  direction: -1 | 1,
): EditableBlock[] {
  const target = index + direction;
  if (target < 0 || target >= blocks.length) {
    return [...blocks];
  }
  const next = [...blocks];
  const current = next[index] as EditableBlock;
  next[index] = next[target] as EditableBlock;
  next[target] = current;
  return next;
}

/** Замена блока по типу: тип — ключ блока в редакторе. */
export function replaceBlock(
  blocks: readonly EditableBlock[],
  type: ShopBlockType,
  patch: Partial<EditableBlock>,
): EditableBlock[] {
  return blocks.map((block) => (block.type === type ? { ...block, ...patch } : block));
}
