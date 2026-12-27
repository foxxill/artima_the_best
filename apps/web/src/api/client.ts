export interface ApiErrorBody {
  readonly code?: string;
  readonly message?: string;
  readonly details?: unknown;
  readonly requestId?: string;
}

/** Доменная ошибка API: конверт `{ code, message, details?, requestId }` (baseline §10.2). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const API_PREFIX = '/api';
const CSRF_COOKIE = 'csrf_token';
const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Эти маршруты не пытаемся обновить сессией: иначе получим петлю на самом входе. */
const NO_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];
/** Событие «сервис на обслуживании»: `AppLayout` уводит на `/maintenance` (этап 0.3). */
export const MAINTENANCE_EVENT = 'artima:maintenance';
/** Код ответа API, когда изменяющие запросы заблокированы обслуживанием. */
export const MAINTENANCE_CODE = 'MAINTENANCE_ACTIVE';

let refreshInFlight: Promise<boolean> | null = null;

/**
 * `credentials: 'include'` обязателен: токен живёт в `httpOnly` cookie `access_token`.
 * В dev запрос идёт на тот же origin через прокси Vite, в проде — через реверс-прокси `/api`.
 *
 * Изменяющие запросы несут `x-csrf-token` (double-submit: значение берётся из cookie).
 * На `401 INVALID_TOKEN` один раз обновляем сессию через `/auth/refresh` и повторяем запрос.
 */
export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  retried = false,
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('accept', 'application/json');
  if (init.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  if (!SAFE_METHODS.has(method)) {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) {
      headers.set(CSRF_HEADER, csrf);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_PREFIX}${path}`, { credentials: 'include', ...init, headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Сервер недоступен. Проверьте, что API запущен.');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const body: unknown = text.length > 0 ? parseJson(text) : undefined;

  if (!response.ok) {
    const errorBody = (body ?? {}) as ApiErrorBody;
    const refreshable =
      !retried &&
      response.status === 401 &&
      errorBody.code === 'INVALID_TOKEN' &&
      !NO_REFRESH_PATHS.some((prefix) => path.startsWith(prefix));
    if (refreshable && (await refreshSession())) {
      return apiRequest<T>(path, init, true);
    }

    // Обслуживание — событие приложения, а не ошибка конкретной формы: витрина
    // показывает страницу `/maintenance`, форма не мигает красным.
    if (errorBody.code === MAINTENANCE_CODE) {
      notifyMaintenance(errorBody.message ?? 'Сервис на обслуживании');
    }

    throw new ApiError(
      response.status,
      errorBody.code ?? 'UNKNOWN_ERROR',
      errorBody.message ?? `Запрос завершился с кодом ${response.status}`,
      errorBody.details,
    );
  }

  return body as T;
}

/**
 * Сообщение об обслуживании по всему приложению. `CustomEvent` вместо состояния:
 * клиент API не должен зависеть от React-дерева.
 */
function notifyMaintenance(message: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(new CustomEvent(MAINTENANCE_EVENT, { detail: { message } }));
}

/**
 * Один refresh на все параллельные 401: иначе ротация уйдёт дважды и сервер погасит
 * всё семейство сессий (защита от повторного использования токена).
 */
function refreshSession(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      const headers = new Headers({ accept: 'application/json' });
      const csrf = readCookie(CSRF_COOKIE);
      if (csrf) {
        headers.set(CSRF_HEADER, csrf);
      }
      const response = await fetch(`${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers,
      });
      return response.ok;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
