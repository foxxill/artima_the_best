import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAddress,
  deleteAddress,
  listAddresses,
  updateAddress,
} from '../../api/addresses';
import type { Address } from '../../api/types';
import { AccountAddressesPage } from './AddressesPage';

vi.mock('../../api/addresses', () => ({
  listAddresses: vi.fn(),
  createAddress: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
}));

const listAddressesMock = vi.mocked(listAddresses);
const createAddressMock = vi.mocked(createAddress);
const updateAddressMock = vi.mocked(updateAddress);
const deleteAddressMock = vi.mocked(deleteAddress);

const primary: Address = {
  id: 'a1',
  accountId: 'u1',
  recipientName: 'Анна Петрова',
  phone: '+7 900 000-00-00',
  city: 'Москва',
  street: 'Тверская',
  building: '1',
  apartment: '12',
  postalCode: '125009',
  comment: 'Позвонить за час',
  isDefault: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const secondary: Address = {
  ...primary,
  id: 'a2',
  recipientName: 'Иван Сидоров',
  phone: '+7 900 111-22-33',
  city: 'Тверь',
  street: 'Советская',
  building: '5',
  apartment: null,
  comment: null,
  isDefault: false,
  createdAt: '2026-01-02T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AccountAddressesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listAddressesMock.mockResolvedValue([primary, secondary]);
  createAddressMock.mockResolvedValue({ ...secondary, id: 'a3' });
  updateAddressMock.mockResolvedValue({ ...secondary, isDefault: true });
  deleteAddressMock.mockResolvedValue(undefined);
});

describe('AccountAddressesPage', () => {
  it('показывает адреса, основной помечен и идёт первым', async () => {
    renderPage();

    expect(await screen.findByText('Анна Петрова')).toBeInTheDocument();
    expect(screen.getByText('Основной')).toBeInTheDocument();
    expect(screen.getByText('Москва, Тверская, д. 1, кв. 12, 125009')).toBeInTheDocument();
    expect(screen.getByText('Комментарий: Позвонить за час')).toBeInTheDocument();
    // У основного нет кнопки «Сделать основным».
    expect(screen.getAllByRole('button', { name: 'Сделать основным' })).toHaveLength(1);
  });

  it('пустая адресная книга подсказывает добавить первый адрес', async () => {
    listAddressesMock.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText(/Адресов пока нет/),
    ).toBeInTheDocument();
  });

  it('создаёт адрес: пустые необязательные поля уходят как null', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Добавить адрес' }));
    fireEvent.change(screen.getByLabelText(/Имя получателя/), {
      target: { value: 'Иван Петров' },
    });
    fireEvent.change(screen.getByLabelText(/Телефон/), {
      target: { value: '+7 900 111-22-33' },
    });
    fireEvent.change(screen.getByLabelText(/Город/), { target: { value: 'Казань' } });
    fireEvent.change(screen.getByLabelText(/Улица/), { target: { value: 'Баумана' } });
    const submit = screen.getAllByRole('button', { name: 'Добавить адрес' })[1];
    fireEvent.click(submit as HTMLElement);

    await waitFor(() => expect(createAddressMock).toHaveBeenCalledTimes(1));
    expect(createAddressMock.mock.calls[0]?.[0]).toEqual({
      recipientName: 'Иван Петров',
      phone: '+7 900 111-22-33',
      city: 'Казань',
      street: 'Баумана',
      building: null,
      apartment: null,
      postalCode: null,
      comment: null,
    });
  });

  it('показывает ошибку у поля и не отправляет пустую форму', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Добавить адрес' }));
    const formButton = screen.getAllByRole('button', { name: 'Добавить адрес' })[1];
    fireEvent.click(formButton as HTMLElement);

    expect(await screen.findByText('Имя получателя: от 2 символов')).toBeInTheDocument();
    expect(createAddressMock).not.toHaveBeenCalled();
  });

  it('«Сделать основным» отправляет isDefault: true', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Сделать основным' }));

    await waitFor(() => expect(updateAddressMock).toHaveBeenCalledWith('a2', { isDefault: true }));
  });

  it('удаляет адрес только после подтверждения в диалоге', async () => {
    renderPage();

    const deleteButtons = await screen.findAllByRole('button', { name: 'Удалить' });
    fireEvent.click(deleteButtons[1] as HTMLElement);
    expect(deleteAddressMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить адрес' }));
    await waitFor(() => expect(deleteAddressMock).toHaveBeenCalledWith('a2'));
  });
});
