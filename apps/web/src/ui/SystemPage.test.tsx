import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { SystemPage, systemCodeFor } from './SystemPage';

describe('SystemPage', () => {
  it('показывает заголовок, описание и действия для кода 404', () => {
    render(
      <SystemPage code="404">
        <a href="/">На главную</a>
      </SystemPage>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/');
  });

  it('поддерживает свой заголовок и описание', () => {
    render(<SystemPage code="410" title="Товар снят" description="Больше не продаётся" />);

    expect(screen.getByRole('heading', { name: 'Товар снят' })).toBeInTheDocument();
    expect(screen.getByText('Больше не продаётся')).toBeInTheDocument();
  });

  it('знает состояния 403, 429, 500, 503 и офлайн', () => {
    const titles = {
      '403': 'Нет доступа',
      '429': 'Слишком много запросов',
      '500': 'Что-то сломалось',
      '503': 'Идёт обслуживание',
      offline: 'Нет сети',
    } as const;

    for (const code of ['403', '429', '500', '503', 'offline'] as const) {
      const { unmount } = render(<SystemPage code={code} />);
      expect(screen.getByRole('heading', { level: 1, name: titles[code] })).toBeInTheDocument();
      unmount();
    }
  });
});

describe('systemCodeFor', () => {
  it('выбирает код по ответу API', () => {
    expect(systemCodeFor(new ApiError(0, 'NETWORK_ERROR', 'нет сети'))).toBe('offline');
    expect(systemCodeFor(new ApiError(403, 'ROLE_REQUIRED', 'нет доступа'))).toBe('403');
    expect(systemCodeFor(new ApiError(404, 'NOT_FOUND', 'нет'))).toBe('404');
    expect(systemCodeFor(new ApiError(410, 'PRODUCT_GONE', 'снят'))).toBe('410');
    expect(systemCodeFor(new ApiError(429, 'RATE_LIMITED', 'часто'))).toBe('429');
    expect(systemCodeFor(new ApiError(503, 'MAINTENANCE_ACTIVE', 'работы'))).toBe('503');
    expect(systemCodeFor(new ApiError(502, 'BAD_GATEWAY', 'сбой'))).toBe('500');
  });

  it('неизвестную ошибку считает сбоем 500', () => {
    expect(systemCodeFor(new Error('boom'))).toBe('500');
    expect(systemCodeFor('boom')).toBe('500');
  });
});