import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getShopAccess,
  getTeam,
  inviteMember,
  removeMember,
  updateMemberRole,
} from '../../api/studio';
import type { TeamView } from '../../api/types';
import { TeamPage } from './TeamPage';

vi.mock('../../api/studio', () => ({
  getTeam: vi.fn(),
  inviteMember: vi.fn(),
  updateMemberRole: vi.fn(),
  removeMember: vi.fn(),
  cancelInvitation: vi.fn(),
  getShopAccess: vi.fn(),
}));

const teamMock = vi.mocked(getTeam);
const inviteMock = vi.mocked(inviteMember);
const roleMock = vi.mocked(updateMemberRole);
const removeMock = vi.mocked(removeMember);
const accessMock = vi.mocked(getShopAccess);

function team(overrides: Partial<TeamView> = {}): TeamView {
  return {
    shopId: 'shop-1',
    myRole: 'SHOP_OWNER',
    limit: 2,
    members: [
      {
        accountId: 'owner-1',
        email: 'owner@example.com',
        role: 'SHOP_OWNER',
        roleLabel: 'Владелец',
        isOwner: true,
        invitedByUserId: null,
        joinedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        accountId: 'member-1',
        email: 'catalog@example.com',
        role: 'SHOP_CATALOG',
        roleLabel: 'Каталог',
        isOwner: false,
        invitedByUserId: 'owner-1',
        joinedAt: '2026-12-20T10:00:00.000Z',
      },
    ],
    invitations: [
      {
        id: 'inv-1',
        email: 'viewer@example.com',
        role: 'SHOP_VIEWER',
        roleLabel: 'Наблюдатель',
        status: 'PENDING',
        expiresAt: '2027-01-04T10:00:00.000Z',
        expired: false,
        invitedByUserId: 'owner-1',
        createdAt: '2026-12-28T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TeamPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TeamPage', () => {
  beforeEach(() => {
    teamMock.mockReset();
    inviteMock.mockReset();
    roleMock.mockReset();
    removeMock.mockReset();
    accessMock.mockReset();
    accessMock.mockResolvedValue({
      shopId: 'shop-1',
      role: 'SHOP_OWNER',
      roleLabel: 'Владелец',
      permissions: {
        BRAND_SPACE: 'FULL',
        CATALOG: 'FULL',
        ORDERS: 'FULL',
        RETURNS: 'FULL',
        PAYOUTS: 'FULL',
        REQUISITES: 'FULL',
        ANALYTICS: 'FULL',
        TEAM: 'FULL',
        AGREEMENT: 'FULL',
      },
    });
  });

  it('показывает владельца, участника, приглашение и лимит', async () => {
    teamMock.mockResolvedValue(team());
    renderPage();

    expect(await screen.findByText('owner@example.com')).toBeInTheDocument();
    expect(screen.getByText('catalog@example.com')).toBeInTheDocument();
    expect(screen.getByText('viewer@example.com')).toBeInTheDocument();
    expect(screen.getByText(/Участников: 1 из 2/)).toBeInTheDocument();
    expect(screen.getByText('Владельца нельзя удалить или понизить')).toBeInTheDocument();
    // Кнопка «Удалить» только у участника, не у владельца.
    expect(screen.getAllByRole('button', { name: 'Удалить' })).toHaveLength(1);
  });

  it('приглашает по email с выбранной ролью', async () => {
    teamMock.mockResolvedValue(team({ invitations: [] }));
    inviteMock.mockResolvedValue(team());
    renderPage();

    const email = await screen.findByPlaceholderText('manager@example.com');
    fireEvent.change(email, { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText('Роль'), { target: { value: 'SHOP_ORDERS' } });
    fireEvent.click(screen.getByRole('button', { name: 'Пригласить' }));

    await waitFor(() =>
      expect(inviteMock).toHaveBeenCalledWith({ email: 'new@example.com', role: 'SHOP_ORDERS' }),
    );
  });

  it('меняет роль и удаляет участника', async () => {
    teamMock.mockResolvedValue(team());
    roleMock.mockResolvedValue(team());
    removeMock.mockResolvedValue(team({ members: team().members.slice(0, 1) }));
    renderPage();

    const select = await screen.findByLabelText('Роль catalog@example.com');
    fireEvent.change(select, { target: { value: 'SHOP_FINANCE' } });
    await waitFor(() => expect(roleMock).toHaveBeenCalledWith('member-1', 'SHOP_FINANCE'));

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(removeMock).toHaveBeenCalledWith('member-1'));
  });

  it('при лимите команды кнопка приглашения недоступна', async () => {
    teamMock.mockResolvedValue(
      team({
        members: [
          ...team().members,
          {
            accountId: 'member-2',
            email: 'orders@example.com',
            role: 'SHOP_ORDERS',
            roleLabel: 'Заказы',
            isOwner: false,
            invitedByUserId: 'owner-1',
            joinedAt: '2026-12-21T10:00:00.000Z',
          },
        ],
        invitations: [],
      }),
    );
    renderPage();

    expect(await screen.findByText(/Участников: 2 из 2/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Пригласить' })).toBeDisabled();
  });
});
