import { useState } from 'react';
import type { BrandPublicInfo, Shop, ShopBlockView, SpaceWarning } from '../../api/types';
import { blockMediaAlt, BrandBlocks } from '../shop/BrandBlocks';

interface SpacePreviewProps {
  readonly shop: Shop;
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
  readonly warnings: readonly SpaceWarning[];
}

/**
 * Превью Brand Space (`STU-05`, `STF-08`, этап 4.4): desktop и mobile, проверка
 * доступности — контраст текста на обложке и alt-тексты медиа. Предупреждения
 * не блокируют публикацию.
 */
export function SpacePreview({ shop, blocks, brand, warnings }: SpacePreviewProps) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const cover = blocks.find((block) => block.type === 'COVER') ?? null;
  const coverImage = cover?.media[0]?.url ?? shop.coverUrl;
  const coverText = cover?.content?.textColor ?? '#ffffff';
  const coverOverlay = cover?.content?.overlayColor ?? '#111111';

  return (
    <section className="space-y-4 rounded-card border border-line bg-paper p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Превью витрины</h2>
        <div role="group" aria-label="Вид превью" className="flex gap-2">
          <button
            type="button"
            aria-pressed={device === 'desktop'}
            onClick={() => setDevice('desktop')}
            className={`rounded-card border px-3 py-1.5 text-sm ${
              device === 'desktop' ? 'border-ink bg-ink text-paper' : 'border-line'
            }`}
          >
            Desktop
          </button>
          <button
            type="button"
            aria-pressed={device === 'mobile'}
            onClick={() => setDevice('mobile')}
            className={`rounded-card border px-3 py-1.5 text-sm ${
              device === 'mobile' ? 'border-ink bg-ink text-paper' : 'border-line'
            }`}
          >
            Mobile
          </button>
        </div>
      </div>

      {warnings.length > 0 ? (
        <ul role="status" className="space-y-1 rounded-card border border-line bg-card p-3 text-sm">
          {warnings.map((warning) => (
            <li key={`${warning.code}-${warning.blockType}`}>⚠ {warning.message}</li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-sm text-muted">
          Проверка доступности пройдена: контраст обложки и alt-тексты в порядке.
        </p>
      )}

      <div
        data-testid="space-preview-frame"
        className={`mx-auto space-y-4 overflow-hidden rounded-card border border-line bg-white p-4 ${
          device === 'mobile' ? 'max-w-sm' : 'max-w-full'
        }`}
      >
        {coverImage ? (
          <div className="relative overflow-hidden rounded-card border border-line">
            <img
              src={coverImage}
              alt={cover ? blockMediaAlt(cover, 0) : `Обложка бренда ${shop.name}`}
              width={1200}
              height={600}
              decoding="async"
              className="h-32 w-full object-cover"
            />
            {cover?.title || cover?.body ? (
              <div
                className="absolute inset-x-0 bottom-0 space-y-1 p-3"
                style={{ backgroundColor: `${coverOverlay}cc`, color: coverText }}
              >
                {cover.title ? <p className="font-display text-lg font-bold">{cover.title}</p> : null}
                {cover.body ? <p className="text-xs leading-5">{cover.body}</p> : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <header className="flex items-center gap-3">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-line/40">
            {shop.logoUrl ? (
              <img
                src={shop.logoUrl}
                alt={shop.name}
                width={56}
                height={56}
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : null}
          </div>
          <div>
            <p className="font-display text-xl font-extrabold tracking-[-0.02em]">{shop.name}</p>
            <p className="text-xs text-muted">
              {shop.city ?? 'Город не указан'}
              {shop.specialization ? ` · ${shop.specialization}` : ''}
            </p>
            {brand.verified ? (
              <p className="text-xs font-medium">Бренд проверен ARTIMA</p>
            ) : null}
          </div>
        </header>

        <BrandBlocks blocks={blocks} />
      </div>
    </section>
  );
}
