import { Route, Routes } from 'react-router';
import { AppLayout } from './AppLayout';
import { RequireAuth } from './RequireAuth';
import { LoginPage } from '../features/auth/LoginPage';
import { CartPage } from '../features/cart/CartPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { NotFoundPage } from '../features/not-found/NotFoundPage';
import { ProductPage } from '../features/product/ProductPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { SellerPage } from '../features/seller/SellerPage';
import { ShopPage } from '../features/shop/ShopPage';

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<CatalogPage />} />
        <Route path="shops/:shopSlug" element={<ShopPage />} />
        <Route path="shops/:shopSlug/products/:productSlug" element={<ProductPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route
          path="cart"
          element={
            <RequireAuth>
              <CartPage />
            </RequireAuth>
          }
        />
        <Route
          path="profile"
          element={
            <RequireAuth>
              <ProfilePage />
            </RequireAuth>
          }
        />
        <Route
          path="seller"
          element={
            <RequireAuth>
              <SellerPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
