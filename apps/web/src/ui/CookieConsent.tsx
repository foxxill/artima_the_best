import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from './Button';
import { Container } from './Container';

/** Ключ согласия в браузере: аналитика включается только после явного «да» (`NAV-06`). */
export const COOKIE_CONSENT_KEY = 'artima.cookieConsent';

export interface CookieConsentValue {
  readonly necessary: true;
  readonly analytics: boolean;
  readonly decidedAt: string;
}

/** Сохранённое согласие или `null`: нет записи — баннер показывается. */
export function readCookieConsent(): CookieConsentValue | null {
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }
    const source = parsed as Record<string, unknown>;
    if (typeof source.analytics !== 'boolean' || typeof source.decidedAt !== 'string') {
      return null;
    }
    return { necessary: true, analytics: source.analytics, decidedAt: source.decidedAt };
  } catch {
    return null;
  }
}

/**
 * Баннер согласия на cookies (`NAV-06`, `NAV-09`, этап 4.1): необходимые cookies
 * работают всегда (вход, корзина, CSRF), аналитика — только после согласия.
 * Выбор хранится в браузере; «Настроить» раскрывает переключатель категорий.
 */
export function CookieConsent() {
  const [decided, setDecided] = useState(() => readCookieConsent() !== null);
  const [customizing, setCustomizing] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  if (decided) {
    return null;
  }

  function save(nextAnalytics: boolean) {
    try {
      window.localStorage.setItem(
        COOKIE_CONSENT_KEY,
        JSON.stringify({ necessary: true, analytics: nextAnalytics, decidedAt: new Date().toISOString() }),
      );
    } catch {
      // Приватный режим может запрещать хранилище: согласие действует до перезагрузки.
    }
    setDecided(true);
  }

  return (
    <div
      role="region"
      aria-label="Согласие на cookies"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-paper/95 backdrop-blur"
    >
      <Container className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
        <p className="max-w-3xl text-sm leading-5 text-ink">
          Необходимые cookies держат вход, корзину и защиту форм. Аналитика — только с вашего
          согласия. Подробнее —{' '}
          <Link to="/legal/cookies" className="underline underline-offset-4">
            политика cookies
          </Link>
          .
        </p>

        {customizing ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="cookie-analytics" className="flex items-center gap-2 text-sm">
              <input
                id="cookie-analytics"
                type="checkbox"
                checked={analytics}
                onChange={(event) => setAnalytics(event.target.checked)}
              />
              Аналитика посещений
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => save(analytics)}>
                Сохранить выбор
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCustomizing(false)}>
                Назад
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => save(true)}>
              Принять все
            </Button>
            <Button variant="outline" size="sm" onClick={() => save(false)}>
              Только необходимые
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCustomizing(true)}>
              Настроить
            </Button>
          </div>
        )}
      </Container>
    </div>
  );
}