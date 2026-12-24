import { Route, Routes } from 'react-router';
import { AppLayout } from './AppLayout';
import { RequireAuth } from './RequireAuth';
import { RequireRole } from './RequireRole';
import { ToastProvider } from '../ui/Toaster';
import { AdminIndex, AdminLayout } from '../features/admin/AdminLayout';
import { AdminProductsPage } from '../features/admin/AdminProductsPage';
import { BrandQueuePage } from '../features/admin/BrandQueuePage';
import { BrandReviewPage } from '../features/admin/BrandReviewPage';
import { CollectionsPage } from '../features/admin/CollectionsPage';
import { CategoriesPage } from '../features/admin/CategoriesPage';
import { BuyersPage } from '../features/admin/BuyersPage';
import { AdminOrdersPage } from '../features/admin/AdminOrdersPage';
import { ReviewsPage } from '../features/admin/ReviewsPage';
import { StaffPage } from '../features/admin/StaffPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { CartPage } from '../features/cart/CartPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { FavoritesPage } from '../features/community/FavoritesPage';
import { FollowingPage } from '../features/community/FollowingPage';
import { HomePage } from '../features/home/HomePage';
import { NotFoundPage } from '../features/not-found/NotFoundPage';
import { CheckoutPage } from '../features/orders/CheckoutPage';
import { DevPayPage } from '../features/orders/DevPayPage';
import { OrderListPage } from '../features/orders/OrderListPage';
import { OrderPage } from '../features/orders/OrderPage';
import { SbpPayPage } from '../features/orders/SbpPayPage';
import { SellerOrdersPage } from '../features/orders/SellerOrdersPage';
import { ProductPage } from '../features/product/ProductPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { SellerPage } from '../features/seller/SellerPage';
import { CollectionPage } from '../features/selects/CollectionPage';
import { SelectsPage } from '../features/selects/SelectsPage';
import { BrandsPage } from '../features/shop/BrandsPage';
import { ShopPage } from '../features/shop/ShopPage';
import { STAFF_ROLES } from '../features/profile/roles';

export function App() {
  return (
    <ToastProvider>
      <AppRoutes />
    </ToastProvider>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="brands" element={<BrandsPage />} />
        <Route path="selects" element={<SelectsPage />} />
        <Route path="selects/:slug" element={<CollectionPage />} />
        <Route path="shops/:shopSlug" element={<ShopPage />} />
        <Route path="shops/:shopSlug/products/:productSlug" element={<ProductPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route
          path="cart"
          element={
            <RequireAuth>
              <CartPage />
            </RequireAuth>
          }
        />
        <Route
          path="checkout"
          element={
            <RequireAuth>
              <CheckoutPage />
            </RequireAuth>
          }
        />
        <Route
          path="orders"
          element={
            <RequireAuth>
              <OrderListPage />
            </RequireAuth>
          }
        />
        <Route
          path="orders/:id"
          element={
            <RequireAuth>
              <OrderPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/orders"
          element={
            <RequireAuth>
              <SellerOrdersPage />
            </RequireAuth>
          }
        />
        <Route
          path="dev/pay/:id"
          element={
            <RequireAuth>
              <DevPayPage />
            </RequireAuth>
          }
        />
        <Route
          path="pay/sbp/:id"
          element={
            <RequireAuth>
              <SbpPayPage />
            </RequireAuth>
          }
        />
        <Route
          path="favorites"
          element={
            <RequireAuth>
              <FavoritesPage />
            </RequireAuth>
          }
        />
        <Route
          path="following"
          element={
            <RequireAuth>
              <FollowingPage />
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
        <Route
          path="admin"
          element={
            <RequireAuth>
              <RequireRole roles={STAFF_ROLES}>
                <AdminLayout />
              </RequireRole>
            </RequireAuth>
          }
        >
          <Route index element={<AdminIndex />} />
          <Route
            path="brands"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <BrandQueuePage />
              </RequireRole>
            }
          />
          <Route
            path="brands/:id"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <BrandReviewPage />
              </RequireRole>
            }
          />
          <Route
            path="products"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <AdminProductsPage />
              </RequireRole>
            }
          />
          <Route
            path="reviews"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <ReviewsPage />
              </RequireRole>
            }
          />
          <Route
            path="categories"
            element={
              <RequireRole roles={['ADMIN']}>
                <CategoriesPage />
              </RequireRole>
            }
          />
          <Route
            path="buyers"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <BuyersPage />
              </RequireRole>
            }
          />
          <Route
            path="orders"
            element={
              <RequireRole roles={['ADMIN']}>
                <AdminOrdersPage />
              </RequireRole>
            }
          />
          <Route
            path="collections"
            element={
              <RequireRole roles={['ADMIN', 'EDITOR']}>
                <CollectionsPage />
              </RequireRole>
            }
          />
          <Route
            path="staff"
            element={
              <RequireRole roles={['ADMIN']}>
                <StaffPage />
              </RequireRole>
            }
          />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
