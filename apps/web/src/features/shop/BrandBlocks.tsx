import type { ShopBlockType, ShopBlockView } from '../../api/types';

/** Подписи блоков Brand Space (`STU-04`): заголовок блока перекрывает подпись. */
export const BLOCK_TITLES: Readonly<Record<ShopBlockType, string>> = {
  COVER: 'Обложка',
  LOGO: 'Логотип',
  STORY: 'История бренда',
  PROCESS: 'Процесс',
  TEAM: 'Команда',
  WORKSHOP: 'Мастерская',
  MATERIALS: 'Материалы',
  LINKS: 'Ссылки',
  LOOKBOOK: 'Лукбук',
};

/** Заголовок блока: свой текст бренда, иначе подпись типа. */
export function blockTitle(block: ShopBlockView): string {
  const title = block.title?.trim() ?? '';
  return title.length > 0 ? title : BLOCK_TITLES[block.type];
}

/** Alt-текст медиа блока: из `content.alts` по порядку, иначе подпись с номером. */
export function blockMediaAlt(block: ShopBlockView, index: number): string {
  const alt = block.content?.alts?.[index]?.trim() ?? '';
  return alt.length > 0 ? alt : `${blockTitle(block)} — фото ${index + 1}`;
}

/**
 * Блоки Brand Space на витрине (`PUB-08`, `PUB-10`, этап 4.4): обложка и лого
 * рисуются шапкой, остальные блоки — секциями в порядке `position`.
 */
export function BrandBlocks({ blocks }: { readonly blocks: readonly ShopBlockView[] }) {
  const visible = blocks.filter((block) => block.type !== 'COVER' && block.type !== 'LOGO');
  if (visible.length === 0) {
    return null;
  }
  return (
    <div className="space-y-6">
      {visible.map((block) => (
        <BrandBlock key={block.id} block={block} />
      ))}
    </div>
  );
}

/** Один блок: текст, медиа-галерея или внешние ссылки (`BRD-07`). */
export function BrandBlock({ block }: { readonly block: ShopBlockView }) {
  if (block.type === 'LINKS') {
    return <LinksBlock block={block} />;
  }
  const title = blockTitle(block);
  return (
    <section className="rounded-card border border-line bg-paper p-5">
      <h2 className="label-micro">{title}</h2>
      {block.body ? (
        <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-ink">
          {block.body}
        </p>
      ) : null}
      {block.media.length > 0 ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {block.media.map((media, index) => (
            <li key={media.id} className="overflow-hidden rounded-card border border-line">
              <img
                src={media.card}
                alt={blockMediaAlt(block, index)}
                width={640}
                height={480}
                loading="lazy"
                decoding="async"
                className="h-48 w-full object-cover"
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Внешние ссылки (`BRD-07`): помечены как внешние, платформа предупреждает,
 * что покупки вне ARTIMA не поддерживаются.
 */
function LinksBlock({ block }: { readonly block: ShopBlockView }) {
  const links = block.content?.links ?? [];
  return (
    <section className="rounded-card border border-line bg-paper p-5">
      <h2 className="label-micro">{blockTitle(block)}</h2>
      {block.body ? (
        <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-ink">
          {block.body}
        </p>
      ) : null}
      {links.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {links.map((link) => (
            <li key={link.url} className="flex items-center gap-2">
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-signal-strong"
              >
                {link.label}
              </a>
              <span className="text-xs text-muted">внешняя ссылка</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-xs text-muted">
        Ссылки ведут на внешние ресурсы бренда. Покупки вне ARTIMA платформой не поддерживаются.
      </p>
    </section>
  );
}
