import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { disableMfa, setupMfa, verifyMfa } from '../../api/auth';
import type { MfaStatus } from '../../api/types';
import { MfaPage } from './MfaPage';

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

const sessionMock: { data: { email: string; mfa: MfaStatus } | null } = { data: null };

vi.mock('../../app/session', () => ({
  sessionKey: ['session'],
  useSession: () => ({ data: sessionMock.data, isPending: false }),
}));

const setupMock = vi.mocked(setupMfa);
const verifyMock = vi.mocked(verifyMfa);
const disableMock = vi.mocked(disableMfa);

function status(overrides: Partial<MfaStatus> = {}): MfaStatus {
  return { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null, ...overrides };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/2fa']}>
        <Routes>
          <Route path="/2fa" element={<MfaPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('MfaPage', () => {
  beforeEach(() => {
    setupMock.mockReset();
    verifyMock.mockReset();
    disableMock.mockReset();
    sessionMock.data = { email: 'anna@example.com', mfa: status() };
  });

  it('включение: setup показывает otpauth-ссылку, verify отдаёт резервные коды', async () => {
    setupMock.mockResolvedValue({
      secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
      otpauthUri: 'otpauth://totp/ARTIMA:anna%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    });
    verifyMock.mockResolvedValue({
      recoveryCodes: ['AAAAA-BBBBB', 'CCCCC-DDDDD'],
    });
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Включить 2FA' }));

    expect(
      await screen.findByText(/otpauth:\/\/totp\/ARTIMA:anna%40example\.com/),
    ).toBeInTheDocument();
    expect(screen.getByText('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: ' 654321 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить и включить' }));

    await waitFor(() => expect(verifyMock.mock.calls[0]?.[0]).toBe('654321'));
    expect(await screen.findByText('AAAAA-BBBBB')).toBeInTheDocument();
    expect(screen.getByText('CCCCC-DDDDD')).toBeInTheDocument();
    expect(screen.getByText('Двухфакторная проверка включена.')).toBeInTheDocument();
  });

  it('обязательная для роли проверка не предлагает отключение', () => {
    sessionMock.data = {
      email: 'admin@example.com',
      mfa: status({ enabled: true, required: true, recoveryCodesLeft: 8 }),
    };
    renderPage();

    expect(screen.getByText('Отключить проверку нельзя: она обязательна для вашей роли.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отключить 2FA' })).not.toBeInTheDocument();
  });

  it('отключение по коду вызывает disableMfa', async () => {
    sessionMock.data = { email: 'anna@example.com', mfa: status({ enabled: true, recoveryCodesLeft: 9 }) };
    disableMock.mockResolvedValue(undefined);
    renderPage();

    fireEvent.change(screen.getByPlaceholderText('123456 или XXXXX-XXXXX'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отключить 2FA' }));

    await waitFor(() => expect(disableMock.mock.calls[0]?.[0]).toBe('123456'));
  });
});