import { Navigate, Route, Routes } from 'react-router';
import { AppLayout } from './AppLayout';
import { LegacyCatalogRedirect, LegacyShopRedirect } from './LegacyRedirects';
import { RequireAuth } from './RequireAuth';
import { RequireRole } from './RequireRole';
import { SystemFlagsProvider } from './SystemFlagsProvider';
import { ToastProvider } from '../ui/Toaster';
import { AccountAddressesPage } from '../features/account/AddressesPage';
import { AiHistoryPage } from '../features/account/AiHistoryPage';
import { AccountBrandsPage } from '../features/account/AccountBrandsPage';
import { AccountCollectionPage } from '../features/account/CollectionDetailPage';
import { AccountCollectionsPage } from '../features/account/CollectionsPage';
import { AccountFavoritesPage } from '../features/account/AccountFavoritesPage';
import { AccountIndexPage } from '../features/account/AccountIndexPage';
import { AccountLayout } from '../features/account/AccountLayout';
import { NotificationsPage } from '../features/account/NotificationsPage';
import { AccountOrdersPage } from '../features/account/AccountOrdersPage';
import { AccountProfilePage } from '../features/account/AccountProfilePage';
import { AccountReviewsPage } from '../features/account/AccountReviewsPage';
import { AccountSecurityPage } from '../features/account/AccountSecurityPage';
import { AdminIndex, AdminLayout } from '../features/admin/AdminLayout';
import { AdminProductsPage } from '../features/admin/AdminProductsPage';
import { ModerationProductPage } from '../features/admin/ModerationProductPage';
import { ModerationQueuePage } from '../features/admin/ModerationQueuePage';
import { ApplicationQueuePage } from '../features/admin/ApplicationQueuePage';
import { Brand360Page } from '../features/admin/Brand360Page';
import { BrandReviewPage } from '../features/admin/BrandReviewPage';
import { CollectionsPage } from '../features/admin/CollectionsPage';
import { SelectionsPage } from '../features/admin/SelectionsPage';
import { SearchQualityPage } from '../features/admin/SearchQualityPage';
import { StorefrontsPage } from '../features/admin/StorefrontsPage';
import { CategoriesPage } from '../features/admin/CategoriesPage';
import { BuyersPage } from '../features/admin/BuyersPage';
import { AdminOrdersPage } from '../features/admin/AdminOrdersPage';
import { ReviewsPage } from '../features/admin/ReviewsPage';
import { StaffPage } from '../features/admin/StaffPage';
import { TaxonomyPage } from '../features/admin/TaxonomyPage';
import { LoginPage } from '../features/auth/LoginPage';
import { MfaPage } from '../features/auth/MfaPage';
import { InvitationPage } from '../features/auth/InvitationPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { CartPage } from '../features/cart/CartPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { CategoriesIndexPage } from '../features/catalog/CategoriesIndexPage';
import { CategoryPage } from '../features/catalog/CategoryPage';
import { TagPage } from '../features/catalog/TagPage';
import { HomePage } from '../features/home/HomePage';
import { NotFoundPage } from '../features/not-found/NotFoundPage';
import { SearchPage } from '../features/search/SearchPage';
import { BrandTermsPage } from '../features/shop/BrandTermsPage';
import { BrandAboutPage } from '../features/shop/BrandAboutPage';
import { BrandSpacePage } from '../features/shop/BrandSpacePage';
import {
  AboutPage,
  AiPage,
  ForBrandsApplyPage,
  ForBrandsPage,
  ForBrandsTermsPage,
  HelpPage,
  HowWeCuratePage,
  LegalPage,
  ReportIpPage,
  ReportPage,
} from '../features/static/StaticPages';
import { SimilarPage } from '../features/product/SimilarPage';
import { StatusPage } from '../features/system/StatusPage';
import { CheckoutPage } from '../features/orders/CheckoutPage';
import { CheckoutSuccessPage } from '../features/orders/CheckoutSuccessPage';
import { DevPayPage } from '../features/orders/DevPayPage';
import { OrderPage } from '../features/orders/OrderPage';
import { PaymentFailedPage } from '../features/orders/PaymentFailedPage';
import { SbpPayPage } from '../features/orders/SbpPayPage';
import { SellerOrdersPage } from '../features/orders/SellerOrdersPage';
import { TrackOrderPage } from '../features/orders/TrackOrderPage';
import { DocumentsPage } from '../features/seller/DocumentsPage';
import { OnboardingPage } from '../features/seller/OnboardingPage';
import { SellerChangesPage } from '../features/seller/SellerChangesPage';
import { SellerReviewsPage } from '../features/seller/SellerReviewsPage';
import { TeamPage } from '../features/seller/TeamPage';
import { VacationPage } from '../features/seller/VacationPage';
import { StudioSpaceEditorPage } from '../features/seller/StudioSpaceEditorPage';
import { VerificationPage } from '../features/seller/VerificationPage';
import { ProductPage } from '../features/product/ProductPage';
import { ArchivePage } from '../features/archive/ArchivePage';
import { SellerPage } from '../features/seller/SellerPage';
import { CollectionPage } from '../features/selects/CollectionPage';
import { MaintenancePage } from '../features/system/MaintenancePage';
import { SelectsPage } from '../features/selects/SelectsPage';
import { BrandsPage } from '../features/shop/BrandsPage';
import { NewBrandsPage } from '../features/shop/NewBrandsPage';
import { PublicApplicationPage } from '../features/shop/PublicApplicationPage';
import { STAFF_ROLES } from '../features/profile/roles';

export function App() {
  return (
    <ToastProvider>
      <SystemFlagsProvider>
        <AppRoutes />
      </SystemFlagsProvider>
    </ToastProvider>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="maintenance" element={<MaintenancePage />} />
        <Route path="categories" element={<CategoriesIndexPage />} />
        <Route path="c/:category" element={<CategoryPage />} />
        <Route path="c/:category/:sub" element={<CategoryPage />} />
        <Route path="tag/:tag" element={<TagPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route
          path="new"
          element={
            <CatalogPage
              newOnly
              title="Новинки"
              subtitle="Опубликовано за последние 30 дней."
            />
          }
        />
        <Route path="new-brands" element={<NewBrandsPage />} />
        <Route path="p/:slugAndId" element={<ProductPage />} />
        <Route path="p/:slugAndId/similar" element={<SimilarPage />} />
        <Route path="b/:brand" element={<BrandSpacePage />} />
        <Route path="b/:brand/about" element={<BrandAboutPage />} />
        <Route path="b/:brand/terms" element={<BrandTermsPage />} />
        <Route path="brands" element={<BrandsPage />} />
        <Route path="selects" element={<SelectsPage />} />
        <Route path="selects/:slug" element={<CollectionPage />} />
        <Route path="archive/:slugAndId" element={<ArchivePage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="how-we-curate" element={<HowWeCuratePage />} />
        <Route path="ai" element={<AiPage />} />
        <Route path="for-brands" element={<ForBrandsPage />} />
        <Route path="for-brands/terms" element={<ForBrandsTermsPage />} />
        <Route path="for-brands/apply" element={<ForBrandsApplyPage />} />
        <Route path="for-brands/application/:token" element={<PublicApplicationPage />} />
        <Route path="help/*" element={<HelpPage />} />
        <Route path="legal/*" element={<LegalPage />} />
        <Route path="report" element={<ReportPage />} />
        <Route path="report/ip" element={<ReportIpPage />} />
        {/* Гостевое отслеживание (`PUB-28`, этап 6.5): форма и magic-link из письма. */}
        <Route path="track" element={<TrackOrderPage />} />
        <Route path="track/:token" element={<TrackOrderPage />} />
        <Route path="status" element={<StatusPage />} />
        {/* Старые адреса (`D-07`, этап 4.1): живут алиасами и заменяются каноническими. */}
        <Route path="catalog" element={<LegacyCatalogRedirect />} />
        <Route path="shops/:shopSlug" element={<LegacyShopRedirect />} />
        <Route path="shops/:shopSlug/products/:productSlug" element={<ProductPage />} />
        <Route path="invite/:token" element={<InvitationPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route
          path="2fa"
          element={
            <RequireAuth>
              <MfaPage />
            </RequireAuth>
          }
        />
        <Route path="register" element={<RegisterPage />} />
        {/* Корзина и checkout доступны гостю (этапы 6.1, 6.5): вход не обязателен. */}
        <Route path="cart" element={<CartPage />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="checkout/success/:groupId" element={<CheckoutSuccessPage />} />
        <Route path="checkout/payment-failed" element={<PaymentFailedPage />} />
        <Route
          path="account"
          element={
            <RequireAuth>
              <AccountLayout />
            </RequireAuth>
          }
        >
          <Route index element={<AccountIndexPage />} />
          <Route path="profile" element={<AccountProfilePage />} />
          <Route path="security" element={<AccountSecurityPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="addresses" element={<AccountAddressesPage />} />
          <Route path="collections" element={<AccountCollectionsPage />} />
          <Route path="collections/:id" element={<AccountCollectionPage />} />
          <Route path="orders" element={<AccountOrdersPage />} />
          <Route path="favorites" element={<AccountFavoritesPage />} />
          <Route path="brands" element={<AccountBrandsPage />} />
          <Route path="reviews" element={<AccountReviewsPage />} />
          <Route path="ai-history" element={<AiHistoryPage />} />
        </Route>
        <Route path="orders" element={<Navigate to="/account/orders" replace />} />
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
          path="seller/reviews"
          element={
            <RequireAuth>
              <SellerReviewsPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/changes"
          element={
            <RequireAuth>
              <SellerChangesPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/onboarding"
          element={
            <RequireAuth>
              <OnboardingPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/verification"
          element={
            <RequireAuth>
              <VerificationPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/documents"
          element={
            <RequireAuth>
              <DocumentsPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/team"
          element={
            <RequireAuth>
              <TeamPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/vacation"
          element={
            <RequireAuth>
              <VacationPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/space"
          element={
            <RequireAuth>
              <StudioSpaceEditorPage />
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
        <Route path="favorites" element={<Navigate to="/account/favorites" replace />} />
        <Route path="following" element={<Navigate to="/account/brands" replace />} />
        <Route path="profile" element={<Navigate to="/account/profile" replace />} />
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
            path="applications"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <ApplicationQueuePage />
              </RequireRole>
            }
          />
          <Route
            path="applications/:id"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <BrandReviewPage />
              </RequireRole>
            }
          />
          <Route
            path="brands/:id"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <Brand360Page />
              </RequireRole>
            }
          />
          <Route path="brands" element={<Navigate to="/admin/applications" replace />} />
          <Route
            path="products"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <AdminProductsPage />
              </RequireRole>
            }
          />
          <Route
            path="moderation/products"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <ModerationQueuePage />
              </RequireRole>
            }
          />
          <Route
            path="moderation/products/:id"
            element={
              <RequireRole roles={['ADMIN', 'MODERATOR']}>
                <ModerationProductPage />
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
            path="taxonomy"
            element={
              <RequireRole roles={['ADMIN']}>
                <TaxonomyPage />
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
            path="selections"
            element={
              <RequireRole roles={['ADMIN', 'EDITOR']}>
                <SelectionsPage />
              </RequireRole>
            }
          />
          <Route
            path="storefronts"
            element={
              <RequireRole roles={['ADMIN', 'EDITOR']}>
                <StorefrontsPage />
              </RequireRole>
            }
          />
          <Route
            path="search-quality"
            element={
              <RequireRole roles={['ADMIN', 'EDITOR']}>
                <SearchQualityPage />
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
