import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreateShop } from './queries';
import { ShopCreateForm } from './ShopCreateForm';

vi.mock('./queries', () => ({
  useCreateShop: vi.fn(),
}));

const createShopMock = vi.fn();
const useCreateShopMock = vi.mocked(useCreateShop);

beforeEach(() => {
  vi.clearAllMocks();
  createShopMock.mockResolvedValue({});
  useCreateShopMock.mockReturnValue({
    mutateAsync: createShopMock,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateShop>);
});

describe('ShopCreateForm', () => {
  it('не спрашивает адрес витрины: его строит сервер из названия', () => {
    render(<ShopCreateForm />);

    expect(screen.queryByPlaceholderText('keramika-u-morya')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Адрес витрины')).not.toBeInTheDocument();
  });

  it('отправляет POST без slug', async () => {
    render(<ShopCreateForm />);

    fireEvent.change(screen.getByLabelText('Название'), {
      target: { value: 'Керамика у моря' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать бренд' }));

    await waitFor(() => expect(createShopMock).toHaveBeenCalledTimes(1));

    const payload = createShopMock.mock.calls[0]?.[0];
    expect(payload).toMatchObject({
      name: 'Керамика у моря',
      shippingPriceMinor: 0,
      pickupAvailable: true,
    });
    expect(payload).not.toHaveProperty('slug');
  });
});
