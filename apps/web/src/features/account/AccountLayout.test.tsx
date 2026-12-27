import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AccountLayout } from './AccountLayout';

const sessionMock = vi.hoisted(() => ({ roles: ['BUYER'] as string[] }));

vi.mock('../../app/session', () => ({
  useSession: () => ({
    data: {
      userId: 'u1',
      email: 'anna@example.com',
      roles: sessionMock.roles,
      status: 'ACTIVE',
    },
  }),
}));

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/account/reviews']}>
      <Routes>
        <Route path="/account" element={<AccountLayout />}>
          <Route path="reviews" element={<p>Раздел отзывов</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('AccountLayout', () => {
  it('показывает вкладки кабинета и вложенный раздел', () => {
    sessionMock.roles = ['BUYER'];
    renderLayout();

    expect(screen.getByRole('navigation', { name: 'Личный кабинет' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute(
      'href',
      '/account/profile',
    );
    expect(screen.getByRole('link', { name: 'Заказы' })).toHaveAttribute('href', '/account/orders');
    expect(screen.getByRole('link', { name: 'Адреса' })).toHaveAttribute(
      'href',
      '/account/addresses',
    );
    expect(screen.getByRole('link', { name: 'Коллекции' })).toHaveAttribute(
      'href',
      '/account/collections',
    );
    expect(screen.getByRole('link', { name: 'Избранное' })).toHaveAttribute(
      'href',
      '/account/favorites',
    );
    expect(screen.getByRole('link', { name: 'Бренды' })).toHaveAttribute('href', '/account/brands');
    expect(screen.getByRole('link', { name: 'Отзывы' })).toHaveAttribute('href', '/account/reviews');
    expect(screen.getByText('Раздел отзывов')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Кабинет бренда →' })).not.toBeInTheDocument();
  });

  it('показывает переход в кабинет бренда только продавцу', () => {
    sessionMock.roles = ['BUYER', 'SELLER'];
    renderLayout();

    expect(screen.getByRole('link', { name: 'Кабинет бренда →' })).toHaveAttribute(
      'href',
      '/seller',
    );
  });
});
