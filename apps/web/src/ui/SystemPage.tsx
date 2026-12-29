import type { ReactNode } from 'react';
import { ApiError } from '../api/client';
import { Seo } from './Seo';

/** Системные состояния витрины (`SYS-01…SYS-08`, этап 4.1): коды и подписи по умолчанию. */
export type SystemCode = '403' | '404' | '410' | '429' | '500' | '503' | 'offline';

interface SystemCopy {
  readonly title: string;
  readonly text: string;
}

const SYSTEM_COPY: Record<SystemCode, SystemCopy> = {
  '403': {
    title: 'Нет доступа',
    text: 'Раздел закрыт для вашей роли. Войдите другим аккаунтом или запросите доступ у владельца бренда.',
  },
  '404': {
    title: 'Страница не найдена',
    text: 'Возможно, ссылка устарела или раздел переехал. Начните с категорий или поиска.',
  },
  '410': {
    title: 'Больше не доступно',
    text: 'Объект снят с витрины и больше не показывается.',
  },
  '429': {
    title: 'Слишком много запросов',
    text: 'Мы получили слишком много запросов подряд. Подождите минуту и попробуйте снова.',
  },
  '500': {
    title: 'Что-то сломалось',
    text: 'На нашей стороне произошёл сбой. Попробуйте повторить — если не поможет, вернитесь позже.',
  },
  '503': {
    title: 'Идёт обслуживание',
    text: 'Мы обновляем витрину и скоро вернёмся.',
  },
  offline: {
    title: 'Нет сети',
    text: 'Соединение потеряно. Проверьте подключение и попробуйте снова.',
  },
};

export interface SystemPageProps {
  readonly code: SystemCode;
  /** Свой заголовок, если состояние нужно назвать точнее («Товар не найден»). */
  readonly title?: string;
  readonly description?: string;
  /** Действия: ссылки и кнопки под текстом. */
  readonly children?: ReactNode;
}

/**
 * Системный экран (`SYS-01…SYS-08`): 403, 404, 410, 429, 500, 503 и офлайн.
 * Один компонент на все состояния: клавиатурная навигация — обычные ссылки и кнопки.
 */
export function SystemPage({ code, title, description, children }: SystemPageProps) {
  const copy = SYSTEM_COPY[code];
  return (
    <section
      aria-labelledby="system-page-title"
      className="mx-auto max-w-xl space-y-4 py-10 text-center"
    >
      {/* Системные экраны (404/410/403/429/500/503/офлайн) не индексируются (`SYSF-06`). */}
      <Seo title={title ?? copy.title} description={description ?? copy.text} noindex />
      <p className="label-micro">{code === 'offline' ? 'офлайн' : `код ${code}`}</p>
      <h1
        id="system-page-title"
        className="font-display text-3xl font-extrabold tracking-[-0.03em]"
      >
        {title ?? copy.title}
      </h1>
      <p className="text-sm text-muted">{description ?? copy.text}</p>
      {children ? (
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">{children}</div>
      ) : null}
    </section>
  );
}

/**
 * Код системного экрана по ошибке запроса: `403`, `410`, `429` и `5xx` — состояние
 * страницы, `0` (`NETWORK_ERROR`) — офлайн. Неизвестный сбой — `500`.
 */
export function systemCodeFor(error: unknown): SystemCode {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'offline';
    }
    if (error.status === 403) {
      return '403';
    }
    if (error.status === 404) {
      return '404';
    }
    if (error.status === 410) {
      return '410';
    }
    if (error.status === 429) {
      return '429';
    }
    if (error.status === 503) {
      return '503';
    }
    if (error.status >= 500) {
      return '500';
    }
  }
  return '500';
}