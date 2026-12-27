import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { SystemStateService } from '../application/system-state.service.js';
import { MaintenanceInterceptor } from './maintenance.interceptor.js';

interface RequestStub {
  method: string;
  path: string;
  principal?: { userId: string; email: string; roles: string[] };
}

function context(request: RequestStub): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function build(active: boolean) {
  const system = {
    activeMaintenance: vi.fn(async () =>
      active
        ? {
            startsAt: new Date(Date.now() - 60_000),
            endsAt: new Date(Date.now() + 600_000),
            message: 'Обновляем витрину',
          }
        : null,
    ),
  };
  const interceptor = new MaintenanceInterceptor(system as unknown as SystemStateService);
  const next: CallHandler = { handle: () => of('ok') };
  return { interceptor, system, next };
}

describe('MaintenanceInterceptor', () => {
  it('чтение не блокируется даже в обслуживании', async () => {
    const { interceptor, system, next } = build(true);

    await expect(
      lastValueFrom(await interceptor.intercept(context({ method: 'GET', path: '/api/products' }), next)),
    ).resolves.toBe('ok');
    expect(system.activeMaintenance).not.toHaveBeenCalled();
  });

  it('изменяющий запрос гостя получает 503 MAINTENANCE_ACTIVE', async () => {
    const { interceptor, next } = build(true);

    await expect(
      interceptor.intercept(context({ method: 'POST', path: '/api/orders' }), next),
    ).rejects.toMatchObject({ code: 'MAINTENANCE_ACTIVE', httpStatus: 503 });
  });

  it('staff и служебные маршруты проходят', async () => {
    const { interceptor, next } = build(true);

    await expect(
      lastValueFrom(
        await interceptor.intercept(
          context({
            method: 'PATCH',
            path: '/api/admin/system/flags/web.home.promo',
            principal: { userId: 'u1', email: 'admin@example.com', roles: ['ADMIN'] },
          }),
          next,
        ),
      ),
    ).resolves.toBe('ok');

    await expect(
      lastValueFrom(
        await interceptor.intercept(context({ method: 'POST', path: '/api/auth/login' }), next),
      ),
    ).resolves.toBe('ok');
  });

  it('вне обслуживания изменяющий запрос проходит', async () => {
    const { interceptor, next } = build(false);

    await expect(
      lastValueFrom(await interceptor.intercept(context({ method: 'POST', path: '/api/cart/items' }), next)),
    ).resolves.toBe('ok');
  });
});
