import { useState } from 'react';

/**
 * «Поделиться» (`PDP-14`, этап 4.3): нативное меню браузера, а без него —
 * копирование ссылки. OG-превью ссылки — этап 4.7.
 */
export function ShareButton({ title }: { readonly title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // Пользователь закрыл нативное меню — пробуем копирование.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => void share()}
        className="rounded-card border border-line bg-paper px-3 py-1.5 text-sm"
      >
        Поделиться
      </button>
      {copied ? (
        <span role="status" className="text-xs text-muted">
          Ссылка скопирована
        </span>
      ) : null}
    </span>
  );
}
