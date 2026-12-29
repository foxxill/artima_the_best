import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PaymentFailedPage } from './PaymentFailedPage';

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/checkout/payment-failed" element={<PaymentFailedPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PaymentFailedPage (COM-07)', () => {
  it('объясняет причину и предлагает вернуться в корзину', () => {
    renderPage('/checkout/payment-failed');

    expect(screen.getByRole('heading', { name: 'Оплата не прошла' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Вернуться в корзину' })).toHaveAttribute(
      'href',
      '/cart',
    );
    expect(screen.getByRole('link', { name: 'Поддержка' })).toHaveAttribute('href', '/help');
  });

  it('с номером заказа даёт ссылку на заказ', () => {
    renderPage('/checkout/payment-failed?order=o1');

    expect(screen.getByRole('link', { name: 'Открыть заказ' })).toHaveAttribute(
      'href',
      '/orders/o1',
    );
  });
});
