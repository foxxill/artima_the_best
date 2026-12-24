import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminAccount, listAdminAccounts, setAccountStatus } from '../../api/admin';
import type { AdminAccount, AdminAccountDetail } from '../../api/types';
import { BuyersPage } from './BuyersPage';

const session = vi.hoisted(() => ({ roles: ['ADMIN'] as string[] }));

vi.mock('../../app/session', () => ({
  useSession: () => ({
    data: { userId: 'admin-1', email: 'admin@example.com', roles: session.roles },
  }),
}));

vi.mock('../../api/admin', () => ({
  listAdminAccounts: vi.fn(),
  getAdminAccount: vi.fn(),
  setAccountStatus: vi.fn(),
}));

const listMock = vi.mocked(listAdminAccounts);
const detailMock = vi.mocked(getAdminAccount);
const statusMock = vi.mocked(setAccountStatus);

const active: AdminAccount = {
  id: 'a1',
  email: 'anna@example.com',
  status: 'ACTIVE',
  roles: ['BUYER'],
  lastLoginAt: '2026-12-20T10:00:00.000Z',
  createdAt: '2026-12-01T10:00:00.000Z',
};

const blocked: AdminAccount = {
  id: 'a2',
  email: 'banned@example.com',
  status: 'BLOCKED',
  roles: ['BUYER', 'SELLER'],
  lastLoginAt: null,
  createdAt: '2026-11-30T10:00:00.000Z',
};

const activeDetail: AdminAccountDetail = {
  ...active,
  profile: {
    displayName: 'Анна',
    phone: '+79990000000',
    avatarUrl: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
};

function renderPage(initialEntry = '/admin/buyers') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={client}>
        <BuyersPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  session.roles = ['ADMIN'];
  listMock.mockResolvedValue({ items: [active, blocked], nextCursor: null });
  detailMock.mockResolvedValue(activeDetail);
  statusMock.mockResolvedValue({ ...active, status: 'BLOCKED' });
});

describe('BuyersPage', () => {
  it('показывает список: email, роли, статусы и даты', async () => {
    renderPage();

    expect(await screen.findByText('anna@example.com')).toBeInTheDocument();
    const list = screen.getByRole('list');
    expect(within(list).getByText('banned@example.com')).toBeInTheDocument();
    expect(within(list).getByText('роли: Покупатель, Бренд')).toBeInTheDocument();
    expect(within(list).getByText('Активен')).toBeInTheDocument();
    expect(within(list).getByText('Заблокирован')).toBeInTheDocument();
  });

  it('пустой результат показывает подсказку', async () => {
    listMock.mockResolvedValue({ items: [], nextCursor: null });
    renderPage();

    expect(
      await screen.findByText('Аккаунты не найдены — измените запрос или фильтры.'),
    ).toBeInTheDocument();
  });

  it('поиск и фильтры уходят в запрос', async () => {
    renderPage();
    await screen.findByText('anna@example.com');

    fireEvent.change(screen.getByLabelText('Поиск по email'), { target: { value: ' anna ' } });
    fireEvent.change(screen.getByLabelText('Статус'), { target: { value: 'BLOCKED' } });
    fireEvent.change(screen.getByLabelText('Роль'), { target: { value: 'BUYER' } });
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }));

    await waitFor(() =>
      expect(listMock).toHaveBeenLastCalledWith({
        q: 'anna',
        status: 'BLOCKED',
        role: 'BUYER',
        limit: 20,
      }),
    );
  });

  it('«Показать ещё» запрашивает следующую страницу с курсором', async () => {
    listMock.mockImplementation(async (query) =>
      query?.cursor === 'cursor-1'
        ? { items: [blocked], nextCursor: null }
        : { items: [active], nextCursor: 'cursor-1' },
    );
    renderPage();
    await screen.findByText('anna@example.com');

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));

    await waitFor(() =>
      expect(listMock).toHaveBeenLastCalledWith({ limit: 20, cursor: 'cursor-1' }),
    );
    expect(await screen.findByText('banned@example.com')).toBeInTheDocument();
  });

  it('карточка открывает профиль, роли и даты', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Открыть anna@example.com' }));

    await waitFor(() => expect(detailMock).toHaveBeenCalledWith('a1'));
    expect(await screen.findByText('Анна')).toBeInTheDocument();
    expect(screen.getByText('+79990000000')).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Карточка аккаунта anna@example.com' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Заблокировать' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Заказы покупателя →' })).toHaveAttribute(
      'href',
      '/admin/orders?buyerUserId=a1',
    );
  });

  it('админ блокирует аккаунт через диалог подтверждения', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Открыть anna@example.com' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Заблокировать' }));

    const dialog = await screen.findByRole('dialog', { name: 'Заблокировать аккаунт?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Подтвердить блокировку' }));

    await waitFor(() => expect(statusMock).toHaveBeenCalledWith('a1', 'BLOCKED'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('заблокированный аккаунт разблокируется через диалог', async () => {
    detailMock.mockResolvedValue({ ...blocked, profile: null });
    statusMock.mockResolvedValue({ ...blocked, status: 'ACTIVE' });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Открыть banned@example.com' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Разблокировать' }));

    const dialog = await screen.findByRole('dialog', { name: 'Разблокировать аккаунт?' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Подтвердить разблокировку' }),
    );

    await waitFor(() => expect(statusMock).toHaveBeenCalledWith('a2', 'ACTIVE'));
  });

  it('модератор видит карточку, но не кнопку блокировки', async () => {
    session.roles = ['MODERATOR'];
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Открыть anna@example.com' }));

    expect(
      await screen.findByText('Изменять статус аккаунта может только администратор.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Заблокировать' })).toBeNull();
  });

  it('удалённый аккаунт нельзя блокировать из карточки', async () => {
    detailMock.mockResolvedValue({ ...active, status: 'DELETED', profile: null });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Открыть anna@example.com' }));

    expect(
      await screen.findByText('Удалённый аккаунт не блокируется и не разблокируется.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Заблокировать' })).toBeNull();
  });

  it('ошибка self-block показывается в диалоге, он остаётся открытым', async () => {
    statusMock.mockRejectedValue(new Error('Нельзя заблокировать самого себя'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Открыть anna@example.com' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Заблокировать' }));

    const dialog = await screen.findByRole('dialog', { name: 'Заблокировать аккаунт?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Подтвердить блокировку' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Нельзя заблокировать самого себя',
    );
    expect(screen.getByRole('dialog', { name: 'Заблокировать аккаунт?' })).toBeInTheDocument();
  });
});