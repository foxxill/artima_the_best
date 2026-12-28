import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { challengeMfa, login } from '../../api/auth';
import { LoginPage } from './LoginPage';

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  challengeMfa: vi.fn(),
  setupMfa: vi.fn(),
  verifyMfa: vi.fn(),
  disableMfa: vi.fn(),
}));

const loginMock = vi.mocked(login);
const challengeMock = vi.mocked(challengeMfa);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>Главная витрины</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function fillCredentials(): void {
  fireEvent.change(screen.getByPlaceholderText('master@example.com'), {
    target: { value: 'anna@example.com' },
  });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), {
    target: { value: 'test-password-123' },
  });
}

describe('LoginPage', () => {
  beforeEach(() => {
    loginMock.mockReset();
    challengeMock.mockReset();
  });

  it('вход без 2FA сразу открывает витрину', async () => {
    loginMock.mockResolvedValue({
      user: { userId: 'u1', email: 'anna@example.com', roles: ['BUYER'] },
      profile: {
        id: 'p1',
        accountId: 'u1',
        displayName: 'anna',
        phone: null,
        avatarUrl: null,
      },
    });
    renderPage();

    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Главная витрины')).toBeInTheDocument();
  });

  it('вход с 2FA просит код и обменивает challenge на сессию (AUTH-06)', async () => {
    loginMock.mockResolvedValue({ mfaRequired: true, challengeToken: 'challenge-1' });
    challengeMock.mockResolvedValue({
      user: { userId: 'u1', email: 'anna@example.com', roles: ['ADMIN'] },
      profile: {
        id: 'p1',
        accountId: 'u1',
        displayName: 'anna',
        phone: null,
        avatarUrl: null,
      },
    });
    renderPage();

    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Двухфакторная проверка')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));

    await waitFor(() =>
      expect(challengeMock.mock.calls[0]?.[0]).toEqual({
        challengeToken: 'challenge-1',
        code: '654321',
      }),
    );
    expect(await screen.findByText('Главная витрины')).toBeInTheDocument();
  });

  it('неверный код показывает ошибку API и не пускает дальше', async () => {
    loginMock.mockResolvedValue({ mfaRequired: true, challengeToken: 'challenge-2' });
    challengeMock.mockRejectedValue(new Error('Неверный код подтверждения'));
    renderPage();

    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
    await screen.findByText('Двухфакторная проверка');

    fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));

    expect(await screen.findByText(/Неверный код подтверждения/)).toBeInTheDocument();
    expect(screen.queryByText('Главная витрины')).not.toBeInTheDocument();
  });
});