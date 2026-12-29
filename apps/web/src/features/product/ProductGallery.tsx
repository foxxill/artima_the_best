import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

interface ProductGalleryProps {
  readonly images: readonly string[];
  readonly title: string;
  readonly activeIndex: number;
  readonly onSelect: (index: number) => void;
}

/**
 * Галерея карточки товара (`PDP-01`, этап 4.3): главное фото, миниатюры, zoom
 * в диалоге и управление с клавиатуры. Alt-тексты обязательны: главное фото
 * описывает товар и позицию, миниатюры — кнопки с подписью «Фото N».
 */
export function ProductGallery({ images, title, activeIndex, onSelect }: ProductGalleryProps) {
  const [zoomed, setZoomed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const total = images.length;
  const main = images[activeIndex] ?? images[0];

  useEffect(() => {
    if (zoomed) {
      closeRef.current?.focus();
    }
  }, [zoomed]);

  function step(delta: number) {
    if (total === 0) {
      return;
    }
    onSelect((activeIndex + delta + total) % total);
  }

  /** Закрытие zoom возвращает фокус на кнопку «Увеличить фото» (WCAG 2.4.3). */
  function closeZoom() {
    setZoomed(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    }
  }

  /** Tab в модальном zoom не выходит за пределы диалога (WCAG 2.4.3, 2.1.2). */
  function onDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      closeZoom();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) {
      return;
    }
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])'),
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="overflow-hidden rounded-card border border-line bg-paper" onKeyDown={onKeyDown}>
      <div className="relative aspect-square bg-line/40">
        {main ? (
          <img
            src={main}
            alt={`${title} — фото ${activeIndex + 1} из ${total}`}
            width={1000}
            height={1000}
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-ink/70">
            Без фото
          </div>
        )}
        {main ? (
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setZoomed(true)}
            className="absolute bottom-3 right-3 rounded-card border border-line bg-paper px-3 py-1.5 text-xs font-medium"
          >
            Увеличить фото
          </button>
        ) : null}
      </div>

      {total > 0 ? (
        <div className="flex flex-wrap items-center gap-2 p-3">
          <ul className="flex flex-wrap gap-2">
            {images.map((url, index) => (
              <li key={`${url}-${index}`}>
                <button
                  type="button"
                  aria-label={`Фото ${index + 1}`}
                  aria-pressed={activeIndex === index}
                  onClick={() => onSelect(index)}
                  className={`h-16 w-16 overflow-hidden rounded-card bg-line/40 ${
                    activeIndex === index ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper' : ''
                  }`}
                >
                  <img
                    src={url}
                    alt=""
                    width={160}
                    height={160}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                </button>
              </li>
            ))}
          </ul>
          <p className="ml-auto text-xs text-muted" aria-live="polite">
            Фото {activeIndex + 1} из {total}
          </p>
        </div>
      ) : null}

      {zoomed && main ? (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Фото товара: ${title}`}
          tabIndex={-1}
          onKeyDown={onDialogKeyDown}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ink/90 p-4"
        >
          <img
            src={main}
            alt={`${title} — фото ${activeIndex + 1} из ${total}`}
            className="max-h-[80vh] max-w-full rounded-card object-contain"
          />
          <div className="flex items-center gap-3 text-sm text-paper">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={total < 2}
              className="rounded-card border border-paper/40 px-3 py-1.5 disabled:opacity-40"
            >
              ← Предыдущее
            </button>
            <span aria-live="polite">
              {activeIndex + 1} / {total}
            </span>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={total < 2}
              className="rounded-card border border-paper/40 px-3 py-1.5 disabled:opacity-40"
            >
              Следующее →
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={closeZoom}
              className="rounded-card border border-paper/40 px-3 py-1.5"
            >
              Закрыть
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
