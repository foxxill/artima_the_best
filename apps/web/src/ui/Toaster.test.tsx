import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './Toaster';

function Demo() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.success('Сохранено')}>
        Показать
      </button>
      <button type="button" onClick={() => toast.info('Черновик')}>
        Инфо
      </button>
    </div>
  );
}

function renderDemo() {
  return render(
    <ToastProvider>
      <Demo />
    </ToastProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ToastProvider', () => {
  it('показывает уведомление и объявляет его скринридеру', () => {
    renderDemo();
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));

    expect(screen.getByText('Сохранено')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  });

  it('скрывает уведомление по кнопке закрытия', () => {
    renderDemo();
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть уведомление' }));

    expect(screen.queryByText('Сохранено')).not.toBeInTheDocument();
  });

  it('скрывает уведомление автоматически через 4 секунды', () => {
    vi.useFakeTimers();
    renderDemo();
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));
    expect(screen.getByText('Сохранено')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(screen.queryByText('Сохранено')).not.toBeInTheDocument();
  });

  it('без провайдера useToast не ломает рендер (изолированные тесты)', () => {
    render(<Demo />);
    fireEvent.click(screen.getByRole('button', { name: 'Инфо' }));

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
