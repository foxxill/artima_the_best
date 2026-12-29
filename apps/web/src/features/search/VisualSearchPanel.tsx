import { useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../../api/client';
import { uploadReferenceImage } from '../../api/media';
import { searchByImage } from '../../api/search';
import { searchImagePath } from '../../app/paths';

/**
 * Поиск по фото (`AI-F05`, `AI-03`, этап 5.2): файл или вставка из буфера →
 * приватная загрузка (`purpose: SEARCH_REFERENCE`) → признаки и выдача.
 * Референс принадлежит гостевой сессии или аккаунту и живёт до TTL (`D-15`).
 */
export function VisualSearchPanel() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(file: File) {
    setBusy(true);
    setError(null);
    try {
      const mediaId = await uploadReferenceImage(file);
      const result = await searchByImage({ mediaId });
      void navigate(searchImagePath(result.refId));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void submit(file);
    }
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    const file = Array.from(event.clipboardData.files)[0];
    if (file) {
      event.preventDefault();
      void submit(file);
    }
  }

  return (
    <section
      aria-labelledby="visual-search-title"
      onPaste={onPaste}
      className="space-y-3 rounded-btn border border-line bg-white p-5"
    >
      <h2 id="visual-search-title" className="font-display text-lg font-extrabold">
        Поиск по фото
      </h2>
      <p className="max-w-2xl text-sm text-muted">
        Загрузите фото или вставьте его из буфера (Ctrl+V). Мы определим цвет, тон и форму
        кадра — признаки покажем чипами с пометкой «предположительно». Лица не распознаются,
        фото не видят бренды и оно удаляется через 30 дней.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          onChange={onFileChange}
          className="sr-only"
          aria-label="Фото для поиска"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="rounded-full border border-ink px-4 py-2 text-sm font-bold text-ink hover:bg-paper disabled:opacity-60"
        >
          {busy ? 'Ищем по фото…' : 'Выбрать фото'}
        </button>
        <span className="text-xs text-muted">JPEG, PNG, WebP или AVIF, до 10 МБ</span>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-status-danger-text">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function messageOf(cause: unknown): string {
  if (cause instanceof ApiError) {
    return cause.message;
  }
  return cause instanceof Error ? cause.message : 'Не удалось выполнить поиск по фото';
}
