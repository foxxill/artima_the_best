import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

describe('ConfirmDialog', () => {
  it('фокусирует «Отмена», закрывается по Escape и возвращает фокус на триггер', () => {
    const onCancel = vi.fn();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Открыть
          </button>
          {open ? (
            <ConfirmDialog
              title="Удалить?"
              description="Точно?"
              confirmLabel="Удалить"
              onConfirm={() => undefined}
              onCancel={() => {
                onCancel();
                setOpen(false);
              }}
            />
          ) : null}
        </div>
      );
    }

    render(<Host />);
    const trigger = screen.getByRole('button', { name: 'Открыть' });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Удалить?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отмена' })).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('зацикливает Tab внутри диалога и вызывает onConfirm', () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        title="Блокировка"
        description="Аккаунт перестанет входить."
        confirmLabel="Заблокировать"
        onConfirm={onConfirm}
        onCancel={() => undefined}
      />,
    );

    const cancel = screen.getByRole('button', { name: 'Отмена' });
    const confirm = screen.getByRole('button', { name: 'Заблокировать' });
    expect(cancel).toHaveFocus();

    confirm.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(cancel).toHaveFocus();

    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('показывает ошибку и блокирует подтверждение на время запроса', () => {
    render(
      <ConfirmDialog
        title="Блокировка"
        description="Аккаунт перестанет входить."
        confirmLabel="Заблокировать"
        pending
        error={new Error('Нельзя заблокировать самого себя')}
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Нельзя заблокировать самого себя');
    expect(screen.getByRole('button', { name: 'Сохраняем…' })).toBeDisabled();
  });
});