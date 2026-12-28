import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import { categoriesPath } from '../../app/paths';
import { SystemPage } from '../../ui/SystemPage';
import { SuspendedShop, shopNameFromDetails } from '../shop/SuspendedShop';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { ProductUnavailable } from './ProductUnavailable';

/**
 * Ошибка загрузки карточки товара (этап 4.1): `410 SHOP_SUSPENDED` → `SYS-10`,
 * `410 PRODUCT_GONE` → `SYS-02` с похожими, `404 PRODUCT_NOT_FOUND` → системная 404.
 */
export function ProductCardError({ error }: { readonly error: unknown }) {
  if (error instanceof ApiError) {
    if (error.code === 'SHOP_SUSPENDED') {
      return <SuspendedShop shopName={shopNameFromDetails(error.details)} />;
    }
    if (error.code === 'PRODUCT_NOT_FOUND') {
      return (
        <SystemPage
          code="404"
          title="Товар не найден"
          description="Ссылка ведёт на товар, которого нет на витрине."
        >
          <Link to={categoriesPath()}>Все категории →</Link>
        </SystemPage>
      );
    }
    if (error.status === 410) {
      return <ProductUnavailable error={error} />;
    }
  }
  return <SystemErrorPage error={error} />;
}