import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProductGallery } from './ProductGallery';

const IMAGES = ['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg'];

function renderGallery(onSelect = vi.fn()) {
  render(
    <ProductGallery
      images={IMAGES}
      title="Плед крупной вязки"
      activeIndex={0}
      onSelect={onSelect}
    />,
  );
  return onSelect;
}

describe('ProductGallery: доступность (этап 4.7)', () => {
  it('главное фото описывает товар и позицию, миниатюры — кнопки с aria-pressed', () => {
    renderGallery();

    expect(
      screen.getByRole('img', { name: 'Плед крупной вязки — фото 1 из 2' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Фото 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Фото 2' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Фото 1 из 2')).toHaveAttribute('aria-live', 'polite');
  });

  it('zoom открывает модальный диалог и переводит фокус на «Закрыть»', () => {
    renderGallery();

    fireEvent.click(screen.getByRole('button', { name: 'Увеличить фото' }));

    const dialog = screen.getByRole('dialog', { name: 'Фото товара: Плед крупной вязки' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Закрыть' })).toHaveFocus();
  });

  it('Escape закрывает zoom и возвращает фокус на кнопку «Увеличить фото»', () => {
    renderGallery();

    const trigger = screen.getByRole('button', { name: 'Увеличить фото' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('Tab в диалоге зациклен: с последней кнопки уходит на первую', () => {
    renderGallery();

    fireEvent.click(screen.getByRole('button', { name: 'Увеличить фото' }));
    const dialog = screen.getByRole('dialog');
    const close = screen.getByRole('button', { name: 'Закрыть' });
    close.focus();

    fireEvent.keyDown(dialog, { key: 'Tab' });

    expect(screen.getByRole('button', { name: '← Предыдущее' })).toHaveFocus();
  });

  it('стрелки переключают фото и в обычном режиме, и в zoom', () => {
    const onSelect = renderGallery();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Фото 1' }), { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole('button', { name: 'Увеличить фото' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenCalledWith(1);
  });
});
