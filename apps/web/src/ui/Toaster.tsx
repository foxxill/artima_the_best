import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastTone = 'success' | 'info';

interface ToastItem {
  readonly id: number;
  readonly tone: ToastTone;
  readonly text: string;
}

export interface ToastApi {
  readonly success: (text: string) => void;
  readonly info: (text: string) => void;
}

const TOAST_TTL_MS = 4000;
const MAX_VISIBLE = 3;

/**
 * Вне провайдера (например, в изолированных тестах компонента) уведомление становится
 * no-op: рендер не падает, а само приложение всегда обёрнуто в `ToastProvider`.
 */
const NOOP_TOAST: ToastApi = { success: () => undefined, info: () => undefined };

const ToastContext = createContext<ToastApi>(NOOP_TOAST);

const TONE_BAR: Record<ToastTone, string> = {
  success: 'bg-signal',
  info: 'bg-ink',
};

/**
 * Единый слой уведомлений об успехе: `role="status"` и `aria-live="polite"` объявляют
 * сообщение скринридеру, ошибки по-прежнему показываются `ErrorBox` с `role="alert"`.
 */
export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (tone: ToastTone, text: string) => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((current) => [...current.slice(-(MAX_VISIBLE - 1)), { id, tone, text }]);
      timers.current.set(
        id,
        window.setTimeout(() => dismiss(id), TOAST_TTL_MS),
      );
    },
    [dismiss],
  );

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) {
        window.clearTimeout(timer);
      }
      timers.current.clear();
    },
    [],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (text) => show('success', text),
      info: (text) => show('info', text),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="animate-toast-in pointer-events-auto flex items-start gap-3 rounded-btn border border-ink bg-paper px-4 py-3 shadow-[4px_4px_0_0_var(--color-ink)]"
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 h-4 w-1 shrink-0 ${TONE_BAR[toast.tone]}`}
            />
            <p className="min-w-0 flex-1 text-sm font-bold text-ink">{toast.text}</p>
            <button
              type="button"
              aria-label="Закрыть уведомление"
              onClick={() => dismiss(toast.id)}
              className="shrink-0 text-sm text-muted hover:text-ink"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}
