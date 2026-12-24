import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button, buttonClass } from './Button';
import { ErrorBox } from './PageState';

interface ConfirmDialogProps {
  readonly title: string;
  readonly description: ReactNode;
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly pending?: boolean;
  readonly error?: unknown;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/**
 * Модальное подтверждение деструктивного действия (этап 5 «Демо v2»).
 * Доступность: `role="dialog"`, `aria-modal`, начальный фокус на «Отмена»,
 * Escape закрывает, Tab зациклен внутри, после закрытия фокус возвращается на триггер.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Отмена',
  pending = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);

  // Свежий обработчик без перезапуска эффекта фокуса: иначе диалог
  // перефокусировался бы на «Отмена» при каждом рендере (например, при pending).
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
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

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previous?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md space-y-4 rounded-card border border-line bg-paper p-5 shadow-xl"
      >
        <h2
          id={titleId}
          className="font-display text-lg font-extrabold uppercase tracking-[-0.02em]"
        >
          {title}
        </h2>
        <div className="text-sm text-muted">{description}</div>
        {error ? <ErrorBox error={error} /> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            className={buttonClass('outline', 'sm')}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <Button size="sm" disabled={pending} onClick={onConfirm}>
            {pending ? 'Сохраняем…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}