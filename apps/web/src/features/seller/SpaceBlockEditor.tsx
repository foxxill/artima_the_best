import { useRef, useState } from 'react';
import { ALLOWED_IMAGE_TYPES, uploadImage } from '../../api/media';
import type { ShopBlockLink } from '../../api/types';
import { BLOCK_LABELS, MEDIA_BLOCK_TYPES, type EditableBlock } from './spaceEditor';

interface SpaceBlockEditorProps {
  readonly block: EditableBlock;
  readonly index: number;
  readonly total: number;
  readonly disabled: boolean;
  readonly onChange: (patch: Partial<EditableBlock>) => void;
  readonly onMove: (direction: -1 | 1) => void;
  readonly onRemove: () => void;
}

/**
 * Редактор одного блока Brand Space (`STU-04`, этап 4.4): заголовок, текст,
 * медиа с alt-текстами, внешние ссылки (`BRD-07`) и цвета обложки.
 */
export function SpaceBlockEditor({
  block,
  index,
  total,
  disabled,
  onChange,
  onMove,
  onRemove,
}: SpaceBlockEditorProps) {
  const label = BLOCK_LABELS[block.type];
  const hasMedia = MEDIA_BLOCK_TYPES.includes(block.type);

  return (
    <section className="space-y-4 rounded-card border border-line bg-paper p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-base font-semibold">{label}</h3>
          <span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">
            {block.isPublished ? 'опубликован' : 'черновик'}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label={`Поднять блок «${label}»`}
            disabled={disabled || index === 0}
            onClick={() => onMove(-1)}
            className="rounded-card border border-line px-2 py-1 text-sm disabled:opacity-40"
          >
            ↑
          </button>
          <button
            type="button"
            aria-label={`Опустить блок «${label}»`}
            disabled={disabled || index === total - 1}
            onClick={() => onMove(1)}
            className="rounded-card border border-line px-2 py-1 text-sm disabled:opacity-40"
          >
            ↓
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onRemove}
            className="rounded-card border border-line px-2 py-1 text-sm text-signal-strong disabled:opacity-40"
          >
            Удалить
          </button>
        </div>
      </header>

      <label className="block text-sm">
        Заголовок блока
        <input
          value={block.title}
          maxLength={200}
          disabled={disabled}
          onChange={(event) => onChange({ title: event.target.value })}
          className="mt-1 w-full rounded-card border border-line px-3 py-2"
        />
      </label>

      <label className="block text-sm">
        Текст
        <textarea
          value={block.body}
          rows={3}
          maxLength={4000}
          disabled={disabled}
          onChange={(event) => onChange({ body: event.target.value })}
          className="mt-1 w-full rounded-card border border-line px-3 py-2"
        />
      </label>

      {block.type === 'COVER' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm">
            Цвет текста
            <input
              type="color"
              value={block.textColor}
              disabled={disabled}
              onChange={(event) => onChange({ textColor: event.target.value })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            Цвет подложки
            <input
              type="color"
              value={block.overlayColor}
              disabled={disabled}
              onChange={(event) => onChange({ overlayColor: event.target.value })}
            />
          </label>
        </div>
      ) : null}

      {block.type === 'LINKS' ? (
        <LinksEditor block={block} disabled={disabled} onChange={onChange} />
      ) : null}

      {hasMedia ? <MediaEditor block={block} disabled={disabled} onChange={onChange} /> : null}
    </section>
  );
}

/** Внешние ссылки блока `LINKS`: адрес и подпись, до 10 штук (`BRD-07`). */
function LinksEditor({
  block,
  disabled,
  onChange,
}: {
  readonly block: EditableBlock;
  readonly disabled: boolean;
  readonly onChange: (patch: Partial<EditableBlock>) => void;
}) {
  const update = (index: number, patch: Partial<ShopBlockLink>): void => {
    onChange({
      links: block.links.map((link, current) =>
        current === index ? { ...link, ...patch } : link,
      ),
    });
  };
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Внешние ссылки</p>
      <p className="text-xs text-muted">
        Ссылки на сайт и соцсети бренда разрешены. Призывы покупать вне ARTIMA запрещены
        правилами платформы.
      </p>
      {block.links.map((link, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2">
          <input
            aria-label={`Адрес ссылки ${index + 1}`}
            value={link.url}
            placeholder="https://example.com"
            disabled={disabled}
            onChange={(event) => update(index, { url: event.target.value })}
            className="min-w-48 flex-1 rounded-card border border-line px-3 py-1.5"
          />
          <input
            aria-label={`Подпись ссылки ${index + 1}`}
            value={link.label}
            placeholder="Сайт бренда"
            disabled={disabled}
            onChange={(event) => update(index, { label: event.target.value })}
            className="min-w-40 flex-1 rounded-card border border-line px-3 py-1.5"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              onChange({ links: block.links.filter((_, current) => current !== index) })
            }
            className="text-xs text-muted underline underline-offset-4"
          >
            Убрать
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={disabled || block.links.length >= 10}
        onClick={() => onChange({ links: [...block.links, { url: '', label: '' }] })}
        className="rounded-card border border-line px-3 py-1.5 text-sm disabled:opacity-40"
      >
        Добавить ссылку
      </button>
    </div>
  );
}

/** Медиа блока: загрузка фото и alt-текст к каждому (`STU-05`). */
function MediaEditor({
  block,
  disabled,
  onChange,
}: {
  readonly block: EditableBlock;
  readonly disabled: boolean;
  readonly onChange: (patch: Partial<EditableBlock>) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined): Promise<void> => {
    if (!file) {
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadImage(file);
      onChange({
        mediaIds: [...block.mediaIds, uploaded.mediaId],
        mediaThumbs: { ...block.mediaThumbs, [uploaded.mediaId]: uploaded.thumbUrl },
        alts: [...block.alts, ''],
      });
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Не удалось загрузить файл');
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const removeMedia = (index: number): void => {
    const mediaId = block.mediaIds[index] as string;
    const thumbs = { ...block.mediaThumbs };
    delete thumbs[mediaId];
    onChange({
      mediaIds: block.mediaIds.filter((_, current) => current !== index),
      mediaThumbs: thumbs,
      alts: block.alts.filter((_, current) => current !== index),
    });
  };

  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Фото блока</p>
      {block.mediaIds.map((mediaId, index) => (
        <div key={mediaId} className="flex flex-wrap items-center gap-3">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-card border border-line bg-line/30">
            {block.mediaThumbs[mediaId] ? (
              <img
                src={block.mediaThumbs[mediaId]}
                alt=""
                width={56}
                height={56}
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : null}
          </div>
          <input
            aria-label={`Alt-текст фото ${index + 1}`}
            value={block.alts[index] ?? ''}
            placeholder="Что на фото — для незрячих покупателей"
            disabled={disabled}
            onChange={(event) =>
              onChange({
                alts: block.mediaIds.map((_, current) =>
                  current === index ? event.target.value : (block.alts[current] ?? ''),
                ),
              })
            }
            className="min-w-48 flex-1 rounded-card border border-line px-3 py-1.5"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => removeMedia(index)}
            className="text-xs text-muted underline underline-offset-4"
          >
            Убрать
          </button>
        </div>
      ))}
      <input
        ref={inputRef}
        type="file"
        accept={ALLOWED_IMAGE_TYPES.join(',')}
        className="hidden"
        disabled={disabled || uploading || block.mediaIds.length >= 12}
        onChange={(event) => void handleFile(event.currentTarget.files?.[0])}
      />
      <button
        type="button"
        disabled={disabled || uploading || block.mediaIds.length >= 12}
        onClick={() => inputRef.current?.click()}
        className="rounded-card border border-line px-3 py-1.5 text-sm disabled:opacity-40"
      >
        {uploading ? 'Загружаем…' : 'Добавить фото'}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-signal-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}


