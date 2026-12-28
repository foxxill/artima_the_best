import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { saveApplicationDraft, submitBrandApplication } from '../../api/shops';
import type { BrandApplication } from '../../api/types';
import { BrandApplicationForm } from './BrandApplicationForm';

vi.mock('../../api/shops', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/shops')>();
  return { ...actual, saveApplicationDraft: vi.fn(), submitBrandApplication: vi.fn() };
});

const saveDraftMock = vi.mocked(saveApplicationDraft);
const submitMock = vi.mocked(submitBrandApplication);

const application: BrandApplication = {
  id: 'app-1',
  shopId: 'shop-1',
  stage: 'DRAFT',
  draftPayload: null,
  submittedPayload: null,
  brandName: null,
  contactEmail: null,
  categoryIds: [],
  priceFromMinor: null,
  priceToMinor: null,
  publicTokenHash: null,
  submittedAt: null,
  decisionAt: null,
  reapplyAfter: null,
  waitlistReason: null,
  reviewMessage: null,
  curatorUserId: null,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
  messages: [],
};

async function goToLastStep() {
  for (let index = 0; index < 9; index += 1) {
    await userEvent.click(screen.getByRole('button', { name: 'Далее' }));
  }
}

function renderForm(value: BrandApplication | null = null) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BrandApplicationForm application={value} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  saveDraftMock.mockResolvedValue(application);
  submitMock.mockResolvedValue({ status: 'PENDING_REVIEW', application });
});

describe('BrandApplicationForm', () => {
  it('автосохранение черновика уходит на сервер после правки', async () => {
    renderForm();

    await userEvent.type(screen.getByLabelText('Имя и фамилия'), 'Анна');

    await waitFor(() => expect(saveDraftMock).toHaveBeenCalled(), { timeout: 4000 });
    expect(saveDraftMock.mock.calls[0]?.[0]).toMatchObject({ contact: { name: 'Анна' } });
  });

  it('отправка с последнего шага передаёт payload заявки', async () => {
    renderForm();

    await goToLastStep();
    await userEvent.click(screen.getByRole('button', { name: 'Отправить заявку' }));

    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
    expect(submitMock.mock.calls[0]?.[0]).toBeTypeOf('object');
  });

  it('422 APPLICATION_INCOMPLETE открывает шаг с незаполненным полем', async () => {
    submitMock.mockRejectedValue(
      new ApiError(422, 'APPLICATION_INCOMPLETE', 'Заявка заполнена не полностью', {
        missing: ['brand.name'],
      }),
    );
    renderForm();

    await goToLastStep();
    await userEvent.click(screen.getByRole('button', { name: 'Отправить заявку' }));

    expect(await screen.findByLabelText('Название бренда')).toBeInTheDocument();
    expect(screen.getByText('Заполните поле')).toBeInTheDocument();
  });

  it('черновик из прошлой заявки подставляется в поля', () => {
    renderForm({
      ...application,
      draftPayload: { contact: { name: 'Анна Мастерова', role: 'Основатель' } },
    });

    expect(screen.getByLabelText('Имя и фамилия')).toHaveValue('Анна Мастерова');
    expect(screen.getByLabelText('Роль в бренде')).toHaveValue('Основатель');
  });
});
