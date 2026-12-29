import type { ReactNode } from 'react';
import { ApiError } from '../api/client';

export function PageLoading() {
  return (
    <div role="status" aria-live="polite" className="py-16 text-center label-micro">
      Загрузка…
    </div>
  );
}

interface ProductGridLoadingProps {
  readonly count?: number;
  readonly className?: string;
}

/** Скелетон сетки для каталога: форма карточек повторяет будущий результат. */
export function ProductGridLoading({
  count = 8,
  className = 'grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4',
}: ProductGridLoadingProps) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Загрузка каталога…</span>
      <div className={className}>
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="animate-pulse">
            <div className="aspect-square rounded-card bg-card" />
            <div className="mt-3 h-3 w-3/4 rounded-btn bg-card" />
            <div className="mt-2 h-3 w-1/2 rounded-btn bg-card/70" />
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
      className="rounded-card border border-signal/30 bg-white px-4 py-3 text-sm text-ink"
    >
      {message}
      {code ? <span className="ml-2 text-signal-strong">({code})</span> : null}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line bg-white/50 px-6 py-16 text-center text-sm text-muted">
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-display text-2xl font-extrabold uppercase tracking-[-0.03em]">
      {children}
    </h2>
  );
}
