import { describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import {
  getAdminAccount,
  getAdminOrder,
  listAdminAccounts,
  listAdminOrders,
  setAccountStatus,
} from './admin';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const apiRequestMock = vi.mocked(apiRequest);

describe('админские аккаунты', () => {
  it('listAdminAccounts передаёт поиск, фильтры и курсор в query string', async () => {
    apiRequestMock.mockResolvedValue({ items: [], nextCursor: null });

    await listAdminAccounts({
      q: '  anna ',
      status: 'BLOCKED',
      role: 'BUYER',
      cursor: 'abc',
      limit: 20,
    });

    const expected = new URLSearchParams({
      q: 'anna',
      status: 'BLOCKED',
      role: 'BUYER',
      cursor: 'abc',
      limit: '20',
    }).toString();
    expect(apiRequestMock).toHaveBeenCalledWith(`/admin/accounts?${expected}`);
  });

  it('listAdminAccounts без параметров запрашивает /admin/accounts', async () => {
    apiRequestMock.mockResolvedValue({ items: [], nextCursor: null });

    await listAdminAccounts();

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/accounts');
  });

  it('getAdminAccount кодирует id', async () => {
    apiRequestMock.mockResolvedValue({});

    await getAdminAccount('acc/1');

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/accounts/acc%2F1');
  });

  it('setAccountStatus отправляет PATCH со статусом', async () => {
    apiRequestMock.mockResolvedValue({});

    await setAccountStatus('a1', 'BLOCKED');

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/accounts/a1/status', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'BLOCKED' }),
    });
  });

  it('listAdminOrders передаёт номер, фильтры и курсор', async () => {
    apiRequestMock.mockResolvedValue({ items: [], nextCursor: null });

    await listAdminOrders({
      q: ' 000123 ',
      status: 'SHIPPED',
      shopId: 'shop-1',
      buyerUserId: 'buyer-1',
      cursor: 'c1',
      limit: 20,
    });

    const expected = new URLSearchParams({
      q: '000123',
      status: 'SHIPPED',
      shopId: 'shop-1',
      buyerUserId: 'buyer-1',
      cursor: 'c1',
      limit: '20',
    }).toString();
    expect(apiRequestMock).toHaveBeenCalledWith(`/admin/orders?${expected}`);
  });

  it('listAdminOrders без параметров и getAdminOrder с кодированием id', async () => {
    apiRequestMock.mockResolvedValue({});

    await listAdminOrders();
    await getAdminOrder('order/1');

    expect(apiRequestMock).toHaveBeenNthCalledWith(1, '/admin/orders');
    expect(apiRequestMock).toHaveBeenNthCalledWith(2, '/admin/orders/order%2F1');
  });
});