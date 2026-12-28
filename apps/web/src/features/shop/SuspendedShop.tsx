import { Link } from 'react-router';
import { categoriesPath } from '../../app/paths';

/** Имя бренда из `details` ошибки `410 SHOP_SUSPENDED`: поле необязательное. */
export function shopNameFromDetails(details: unknown): string | undefined {
  if (typeof details !== 'object' || details === null) {
    return undefined;
  }
  const name = (details as Record<string, unknown>).name;
  return typeof name === 'string' ? name : undefined;
}

/**
 * Публичное состояние `SYS-10` (этап 3.6): бренд приостановлен и временно не
 * принимает заказы. Приходит как `410 SHOP_SUSPENDED` со страницы бренда и карточки.
 */
export function SuspendedShop({ shopName }: { readonly shopName?: string }) {
  return (
    <div className="mx-auto max-w-xl space-y-3 py-10 text-center">
      <p className="label-micro">Бренд приостановлен</p>
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
        Бренд временно не принимает заказы
      </h1>
      <p className="text-sm text-muted">
        {shopName ? `«${shopName}» ` : 'Бренд '}
        приостановлен: товары не продаются, пока ARTIMA не завершит проверку. Открытые заказы
        исполняются или отменяются по решению модерации.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
        <Link to={categoriesPath()}>Все категории →</Link>
        <Link to="/brands">Все бренды →</Link>
      </div>
    </div>
  );
}