import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteAiHistory,
  deleteAiHistoryItem,
  getAiHistory,
  setAiTrainingOptIn,
  type AiHistoryView,
} from '../../api/ai-history';
import { AiHistoryPage } from './AiHistoryPage';

vi.mock('../../api/ai-history', () => ({
  getAiHistory: vi.fn(),
  deleteAiHistory: vi.fn(),
  deleteAiHistoryItem: vi.fn(),
  setAiTrainingOptIn: vi.fn(),
}));

const historyMock = vi.mocked(getAiHistory);
const deleteAllMock = vi.mocked(deleteAiHistory);
const deleteItemMock = vi.mocked(deleteAiHistoryItem);
const trainingMock = vi.mocked(setAiTrainingOptIn);

const view: AiHistoryView = {
  items: [
    {
      id: 'q1',
      kind: 'QUERY',
      createdAt: '2026-12-29T10:00:00.000Z',
      query: 'синяя ваза',
      normalized: 'синяя ваза',
      intent: 'PRODUCT',
    },
    {
      id: 'ref-1',
      kind: 'IMAGE',
      createdAt: '2026-12-29T11:00:00.000Z',
      refId: 'ref-1',
      features: [{ code: 'color', name: 'Цвет', value: 'Синий' }],
    },
  ],
  aiTrainingOptIn: false,
  retentionDays: { queries: 180, images: 180 },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AiHistoryPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  historyMock.mockResolvedValue(view);
  deleteAllMock.mockResolvedValue(undefined);
  deleteItemMock.mockResolvedValue(undefined);
  trainingMock.mockResolvedValue({ aiTrainingOptIn: true });
});

describe('AiHistoryPage', () => {
  it('показывает запросы и референсы, opt-in выключен по умолчанию', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'История ARTIMA AI' })).toBeInTheDocument();
    expect(screen.getByText('синяя ваза')).toBeInTheDocument();
    expect(screen.getByText('Цвет: Синий')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Повторить поиск' })).toHaveAttribute(
      'href',
      '/search?q=%D1%81%D0%B8%D0%BD%D1%8F%D1%8F%20%D0%B2%D0%B0%D0%B7%D0%B0',
    );
    expect(screen.getByRole('link', { name: 'Открыть выдачу' })).toHaveAttribute(
      'href',
      '/search?image=ref-1',
    );
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByText(/Запросы хранятся 180 дней/)).toBeInTheDocument();
  });

  it('включает согласие на обучение и удаляет элементы истории', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('checkbox'));
    await waitFor(() => expect(trainingMock).toHaveBeenCalledWith(true));

    fireEvent.click(screen.getAllByRole('button', { name: 'Удалить' })[0]!);
    await waitFor(() => expect(deleteItemMock).toHaveBeenCalledWith('q1'));

    fireEvent.click(screen.getByRole('button', { name: 'Удалить всю историю' }));
    await waitFor(() => expect(deleteAllMock).toHaveBeenCalled());
  });

  it('пустая история показывает подсказку', async () => {
    historyMock.mockResolvedValue({ ...view, items: [] });

    renderPage();

    expect(await screen.findByText(/История пуста/)).toBeInTheDocument();
  });
});
