import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { acceptInvitation, declineInvitation, getInvitation } from '../../api/studio';
import type { PublicInvitation } from '../../api/types';
import { InvitationPage } from './InvitationPage';

vi.mock('../../api/studio', () => ({
  getInvitation: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
}));

const sessionMock: { data: { userId: string; email: string; roles: string[] } | null } = {
  data: null,
};

vi.mock('../../app/session', () => ({
  sessionKey: ['session'],
  useSession: () => ({ data: sessionMock.data }),
}));

const invitationMock = vi.mocked(getInvitation);
const acceptMock = vi.mocked(acceptInvitation);
const declineMock = vi.mocked(declineInvitation);

function invitation(overrides: Partial<PublicInvitation> = {}): PublicInvitation {
  return {
    shopName: 'Мастерская Анны',
    shopSlug: 'anna-shop',
    email: 'manager@example.com',
    role: 'SHOP_CATALOG',
    roleLabel: 'Каталог',
    expiresAt: '2027-01-04T10:00:00.000Z',
    status: 'PENDING',
    accountExists: false,
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/invite/token-1']}>
        <Routes>
          <Route path="/invite/:token" element={<InvitationPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('InvitationPage', () => {
  beforeEach(() => {
    invitationMock.mockReset();
    acceptMock.mockReset();
    declineMock.mockReset();
    sessionMock.data = null;
  });

  it('гостю показывает бренд, роль и просит пароль для нового аккаунта', async () => {
    invitationMock.mockResolvedValue(invitation());
    acceptMock.mockResolvedValue({
      shopId: 'shop-1',
      shopName: 'Мастерская Анны',
      role: 'SHOP_CATALOG',
      user: { userId: 'u1', email: 'manager@example.com', roles: ['BUYER', 'SELLER'] },
    });
    renderPage();

    expect(await screen.findByText(/Бренд «Мастерская Анны»/)).toBeInTheDocument();
    expect(screen.getByText('Каталог')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Минимум 8 символов'), {
      target: { value: 'test-password-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Принять приглашение' }));

    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith('token-1', 'test-password-123'));
    expect(await screen.findByText(/Приглашение принято/)).toBeInTheDocument();
  });

  it('вошедшему не нужен пароль', async () => {
    sessionMock.data = { userId: 'u1', email: 'manager@example.com', roles: ['BUYER'] };
    invitationMock.mockResolvedValue(invitation({ accountExists: true }));
    acceptMock.mockResolvedValue({
      shopId: 'shop-1',
      shopName: 'Мастерская Анны',
      role: 'SHOP_CATALOG',
      user: { userId: 'u1', email: 'manager@example.com', roles: ['BUYER', 'SELLER'] },
    });
    renderPage();

    expect(await screen.findByText(/Вы вошли как manager@example.com/)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Минимум 8 символов')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Принять приглашение' }));
    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith('token-1', undefined));
  });

  it('отказ закрывает приглашение без входа', async () => {
    invitationMock.mockResolvedValue(invitation());
    declineMock.mockResolvedValue(undefined);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Отклонить' }));

    await waitFor(() => expect(declineMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Приглашение отклонено/)).toBeInTheDocument();
  });

  it('просроченное приглашение показывает ошибку API', async () => {
    invitationMock.mockRejectedValue(new Error('Срок приглашения истёк'));
    renderPage();

    expect(await screen.findByText(/Срок приглашения истёк/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Принять приглашение' })).not.toBeInTheDocument();
  });
});
