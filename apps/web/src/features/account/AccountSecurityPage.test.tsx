import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MfaStatus } from '../../api/types';
import { AccountSecurityPage } from './AccountSecurityPage';

const sessionMock: { data: { email: string; mfa: MfaStatus } | null; isPending: boolean } = {
  data: null,
  isPending: false,
};

vi.mock('../../app/session', () => ({
  useSession: () => sessionMock,
}));

function status(overrides: Partial<MfaStatus> = {}): MfaStatus {
  return { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null, ...overrides };
}

function renderPage() {
  render(
    <MemoryRouter>
      <AccountSecurityPage />
    </MemoryRouter>,
  );
}

describe('AccountSecurityPage (ACC-19)', () => {
  beforeEach(() => {
    sessionMock.data = { email: 'anna@example.com', mfa: status() };
    sessionMock.isPending = false;
  });

  it('выключенная 2FA предлагает включить проверку', () => {
    renderPage();

    expect(screen.getByText('выключена')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Включить 2FA/ })).toHaveAttribute('href', '/2fa');
  });

  it('включённая 2FA показывает остаток резервных кодов', () => {
    sessionMock.data = {
      email: 'admin@example.com',
      mfa: status({ enabled: true, required: true, recoveryCodesLeft: 7 }),
    };
    renderPage();

    expect(screen.getByText('включена')).toBeInTheDocument();
    expect(screen.getByText('Осталось резервных кодов: 7.')).toBeInTheDocument();
    expect(screen.getByText(/Для вашей роли проверка обязательна/)).toBeInTheDocument();
  });
});