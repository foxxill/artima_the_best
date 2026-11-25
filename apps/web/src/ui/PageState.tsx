import type { ReactNode } from 'react';
import { ApiError } from '../api/client';

export function PageLoading() {
  return <div className="py-16 text-center text-stone-500">Загрузка…</div>;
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
      className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      {message}
      {code ? <span className="ml-2 text-red-500">({code})</span> : null}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-stone-300 px-6 py-10 text-center text-sm text-stone-500">
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-4 text-xl font-semibold tracking-tight">{children}</h2>;
}
