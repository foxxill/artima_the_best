import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AccountIndexPage } from './AccountIndexPage';

describe('AccountIndexPage', () => {
  it('перенаправляет на профиль покупателя', () => {
    render(
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<AccountIndexPage />} />
          <Route path="/account/profile" element={<p>Профиль открыт</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Профиль открыт')).toBeInTheDocument();
  });
});
