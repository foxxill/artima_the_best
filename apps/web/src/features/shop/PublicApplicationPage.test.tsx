import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { getPublicApplication } from '../../api/shops';
import type { PublicApplication } from '../../api/types';
import { PublicApplicationPage } from './PublicApplicationPage';

vi.mock('../../api/shops', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/shops')>();
  return { ...actual, getPublicApplication: vi.fn() };
});

const getPublicApplicationMock = vi.mocked(getPublicApplication);

const application: PublicApplication = {
  stage: 'CHANGES_REQUESTED',
  brandName: 'Мастерская Анны',
  submittedAt: '2026-03-01T10:00:00.000Z',
  decisionAt: '2026-03-02T10:00:00.000Z',
  reapplyAfter: null,
  waitlistReason: null,
  reviewMessage: 'Опишите производство подробнее.',
  messages: [
    {
      id: 'm1',
      applicationId: 'a1',
      authorRole: 'CURATOR',
      authorUserId: 'admin-1',
      body: 'Опишите производство подробнее.',
      createdAt: '2026-03-02T10:00:00.000Z',
    },
  ],
};

function renderPage(path = '/for-brands/application/token-123') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/for-brands/application/:token" element={<PublicApplicationPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getPublicApplicationMock.mockResolvedValue(application);
});

describe('PublicApplicationPage', () => {
  it('показывает статус, сообщение куратора и переписку без входа', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мастерская Анны' })).toBeInTheDocument();
    expect(screen.getByText(/Статус: запрошены уточнения/)).toBeInTheDocument();
    expect(screen.getByText('Сообщение куратора')).toBeInTheDocument();
    expect(screen.getByText('Куратор ARTIMA · ' + new Date('2026-03-02T10:00:00.000Z').toLocaleString('ru-RU'))).toBeInTheDocument();
    expect(getPublicApplicationMock).toHaveBeenCalledWith('token-123');
  });

  it('неизвестный токен — понятное сообщение вместо ошибки', async () => {
    getPublicApplicationMock.mockRejectedValue(
      new ApiError(404, 'APPLICATION_TOKEN_INVALID', 'Ссылка на заявку недействительна'),
    );
    renderPage();

    expect(await screen.findByText(/Ссылка на заявку недействительна/)).toBeInTheDocument();
  });
});
