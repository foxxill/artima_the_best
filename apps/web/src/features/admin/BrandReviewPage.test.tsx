import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addBrandNote,
  assignApplication,
  decideApplication,
  getApplicationReview,
  listApplicationReasons,
} from '../../api/admin';
import type { ApplicationReason, ApplicationReview, Shop } from '../../api/types';
import { BrandReviewPage } from './BrandReviewPage';

vi.mock('../../api/admin', () => ({
  getApplicationReview: vi.fn(),
  listApplicationReasons: vi.fn(),
  decideApplication: vi.fn(),
  assignApplication: vi.fn(),
  addBrandNote: vi.fn(),
}));

const reviewMock = vi.mocked(getApplicationReview);
const reasonsMock = vi.mocked(listApplicationReasons);
const decideMock = vi.mocked(decideApplication);
const assignMock = vi.mocked(assignApplication);
const noteMock = vi.mocked(addBrandNote);

const shop: Shop = {
  id: 's1',
  ownerUserId: 'u1',
  slug: 'anna-shop',
  name: 'Мастерская Анны',
  description: null,
  story: null,
  specialization: null,
  productionInfo: null,
  productionTerms: null,
  websiteUrl: null,
  coverUrl: null,
  logoMediaId: null,
  coverMediaId: null,
  socialLinks: [],
  city: 'Тверь',
  logoUrl: null,
  contactPhone: null,
  pickupAddress: null,
  returnPolicy: null,
  status: 'PENDING_REVIEW',
  isHidden: false,
  shippingPriceMinor: 0,
  pickupAvailable: true,
  vacationFrom: null,
  vacationTo: null,
  vacationMode: null,
  vacationMessage: null,
  closeRequestedAt: null,
  closedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const reasons: ApplicationReason[] = [
  {
    id: 'r1',
    code: 'MEETS_CRITERIA',
    label: 'Соответствует критериям допуска',
    action: 'APPROVE',
    isActive: true,
  },
  {
    id: 'r2',
    code: 'ASSORTMENT_MISMATCH',
    label: 'Ассортимент не подходит площадке',
    action: 'REJECT',
    isActive: true,
  },
  { id: 'r3', code: 'OTHER', label: 'Другая причина', action: null, isActive: true },
];

const review: ApplicationReview = {
  application: {
    id: 'app-1',
    shopId: 's1',
    stage: 'SUBMITTED',
    draftPayload: null,
    submittedPayload: {
      contact: {
        name: 'Анна Мастерова',
        role: 'Основатель',
        email: 'anna@example.com',
        phone: '+7 900 000-00-00',
      },
      brand: { name: 'Мастерская Анны', country: 'Россия', year: 2019 },
    },
    brandName: 'Мастерская Анны',
    contactEmail: 'anna@example.com',
    categoryIds: ['c1'],
    priceFromMinor: 100_000,
    priceToMinor: 900_000,
    publicTokenHash: null,
    submittedAt: '2026-01-02T00:00:00.000Z',
    decisionAt: null,
    reapplyAfter: null,
    waitlistReason: null,
    reviewMessage: null,
    curatorUserId: null,
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    messages: [],
  },
  shop,
  owner: { userId: 'u1', email: 'anna@example.com' },
  curator: null,
  risk: 'HIGH',
  riskFlags: ['RISK_CATEGORY'],
  categories: [{ id: 'c1', name: 'Украшения', slug: 'ukrasheniya', risky: true }],
  events: [],
  notes: [],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/applications/app-1']}>
        <Routes>
          <Route path="/admin/applications/:id" element={<BrandReviewPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BrandReviewPage', () => {
  beforeEach(() => {
    reviewMock.mockReset();
    reasonsMock.mockReset();
    decideMock.mockReset();
    assignMock.mockReset();
    noteMock.mockReset();
    reviewMock.mockResolvedValue(review);
    reasonsMock.mockResolvedValue(reasons);
  });

  it('показывает заявку, чек-лист и причины только для выбранного действия', async () => {
    renderPage();

    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('риск-категория')).toBeInTheDocument();
    expect(screen.getByLabelText('Критерий: Идентичность и контакты')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Критерий: Качество визуального материала (не блокирует)'),
    ).toBeInTheDocument();

    const reasonSelect = screen.getByLabelText('Причина решения');
    expect(reasonSelect).toHaveTextContent('Соответствует критериям допуска');
    expect(reasonSelect).not.toHaveTextContent('Ассортимент не подходит площадке');

    fireEvent.change(screen.getByDisplayValue('Одобрить'), { target: { value: 'REJECT' } });
    expect(screen.getByLabelText('Причина решения')).toHaveTextContent(
      'Ассортимент не подходит площадке',
    );
  });

  it('шаблон сообщения подставляется в поле и уходит в решение вместе с чек-листом', async () => {
    decideMock.mockResolvedValue(review);
    renderPage();

    await screen.findByText('Мастерская Анны');
    fireEvent.change(screen.getByLabelText('Критерий: Идентичность и контакты'), {
      target: { value: 'PASS' },
    });
    fireEvent.change(screen.getByLabelText('Причина решения'), {
      target: { value: 'MEETS_CRITERIA' },
    });
    fireEvent.change(screen.getByLabelText('Шаблон сообщения'), {
      target: { value: 'approve-standard' },
    });
    expect(screen.getByPlaceholderText(/Обязательно для уточнений/)).toHaveValue(
      'Заявка одобрена. Добро пожаловать в ARTIMA! Следующий шаг — онбординг в кабинете бренда.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Применить решение' }));
    await waitFor(() =>
      expect(decideMock).toHaveBeenCalledWith('app-1', {
        action: 'APPROVE',
        reasonCode: 'MEETS_CRITERIA',
        publicMessage:
          'Заявка одобрена. Добро пожаловать в ARTIMA! Следующий шаг — онбординг в кабинете бренда.',
        checklist: { identity: 'PASS' },
      }),
    );
  });

  it('«Взять в работу» назначает куратора и добавляет заметку staff', async () => {
    assignMock.mockResolvedValue(review);
    noteMock.mockResolvedValue({
      id: 'n1',
      shopId: 's1',
      authorUserId: 'admin-1',
      body: 'Заметка',
      createdAt: '2026-01-03T00:00:00.000Z',
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Взять в работу' }));
    await waitFor(() => expect(assignMock).toHaveBeenCalledWith('app-1'));

    fireEvent.change(screen.getByPlaceholderText(/повторная подача/), {
      target: { value: 'Заметка' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить заметку' }));
    await waitFor(() => expect(noteMock).toHaveBeenCalledWith('s1', 'Заметка'));
  });
});

