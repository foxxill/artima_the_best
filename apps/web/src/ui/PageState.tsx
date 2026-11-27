import type { ReactNode } from 'react';
import { ApiError } from '../api/client';

export function PageLoading() {
  return (
    <div role="status" aria-live="polite" className="py-16 text-center label-micro">
      Загрузка…
    </div>
  );
}

/** Скелетон сетки для каталога: форма карточек повторяет будущий результат. */
export function ProductGridLoading({ count = 8 }: { readonly count?: number }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Загрузка каталога…</span>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="animate-pulse">
            <div className="aspect-[4/5] bg-line/50" />
            <div className="mt-3 h-3 w-3/4 bg-line/60" />
            <div className="mt-2 h-3 w-1/2 bg-line/40" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  const message =
    error instanceof ApiError
      ? error.message
      : error instanceof Error
        ? error.message
        : 'Неизвестная ошибка';
  const code = error instanceof ApiError ? error.code : null;

  return (
    <div
      role="alert"
      className="rounded-card border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
    >
      {message}
      {code ? <span className="ml-2 text-red-600">({code})</span> : null}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line px-6 py-16 text-center text-sm text-muted">
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="font-display text-xl font-semibold tracking-tight">{children}</h2>;
}
