import { useState } from 'react';
import { Link } from 'react-router';
import type { BrandApplication, ShopStatus } from '../../api/types';
import { brandPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Button, buttonClass } from '../../ui/Button';
import { ErrorBox, PageLoading, SectionTitle } from '../../ui/PageState';
import { useSellerOrders } from '../orders/queries';
import { useUnseenNotifications } from '../notifications/queries';
import { ApplicationStatus } from './ApplicationStatus';
import { BrandApplicationForm } from './BrandApplicationForm';
import { OnboardingSummary } from './OnboardingSummary';
import { ProductForm } from './ProductForm';
import { SellerNav } from './SellerNav';
import { SellerProducts } from './SellerProducts';
import { ShopCreateForm } from './ShopCreateForm';
import { ShopSettingsForm } from './ShopSettingsForm';
import { canEditApplication } from './applicationPayload';
import { SHOP_STATUS_LABEL } from './labels';
import { useMyApplication, useMyShop, useOnboarding, useSellerProducts } from './queries';

const STATUS_HINT: Readonly<Partial<Record<ShopStatus, string>>> = {
  DRAFT: 'Заявка не отправлена: заполните данные бренда, чтобы модератор открыл витрину.',
  PENDING_REVIEW: 'Заявка на проверке. Статус обновится здесь, когда модератор примет решение.',
  CHANGES_REQUESTED: 'Нужны уточнения: исправьте заявку и отправьте её снова.',
  REJECTED: 'Заявка отклонена: можно исправить данные и подать заново после срока повторной подачи.',
  WAITLISTED: 'Бренд в листе ожидания: заявка отложена до открытия категории или региона.',
  SUSPENDED: 'Бренд приостановлен: витрина и товары скрыты до решения модератора.',
  CLOSED: 'Бренд закрыт.',
  ON_VACATION: 'Бренд в отпуске: витрина открыта, новые заказы — по режиму отпуска.',
  RESTRICTED: 'Бренд ограничен: часть возможностей кабинета может быть недоступна.',
};

export function SellerPage() {
  const shop = useMyShop();
  const hasShop = Boolean(shop.data);
  const products = useSellerProducts(hasShop);
  const orders = useSellerOrders(hasShop);
  const application = useMyApplication(hasShop);
  const onboarding = useOnboarding(shop.data?.status === 'ACTIVE');
  const unseenNotifications = useUnseenNotifications();
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (shop.isPending) {
    return <PageLoading />;
  }
  if (shop.error) {
    return <ErrorBox error={shop.error} />;
  }
  if (!shop.data) {
    return (
      <div className="space-y-6">
        <SellerNav showOrders={false} />
        <ShopCreateForm />
      </div>
    );
  }

  const data = shop.data;
  const productList = products.data ?? [];
  const storefrontCount = productList.filter(
    (product) => product.status === 'PUBLISHED' && !product.isHidden,
  ).length;
  const draftCount = productList.filter((product) => product.status === 'DRAFT').length;
  const toShipCount = (orders.data ?? []).filter((order) => order.status === 'PAID').length;
  const storefrontVisible =
    (data.status === 'ACTIVE' || data.status === 'ON_VACATION' || data.status === 'RESTRICTED') &&
    !data.isHidden;

  return (
    <div className="space-y-8">
      <SellerNav shopSlug={storefrontVisible ? data.slug : null} />

      <header className="space-y-4 rounded-card border border-line bg-paper p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="label-micro">Бренд</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
                {data.name}
              </h1>
              <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium">
                {SHOP_STATUS_LABEL[data.status]}
              </span>
              {data.isHidden ? (
                <span className="rounded-full border border-signal/30 bg-signal/10 px-2.5 py-0.5 text-xs font-medium text-signal-strong">
                  скрыт с витрины
                </span>
              ) : null}
            </div>
            <p className="text-sm text-muted">
              {data.city ?? 'Город не указан'} · доставка{' '}
              {data.shippingPriceMinor === 0
                ? 'бесплатно'
                : formatMinor(data.shippingPriceMinor)}{' '}
              · {data.pickupAvailable ? 'самовывоз' : 'без самовывоза'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/seller/orders" className={buttonClass('primary', 'sm')}>
              Заказы бренда
            </Link>
            {unseenNotifications > 0 ? (
              <Link to="/account/notifications" className={buttonClass('outline', 'sm')}>
                Новых событий: {unseenNotifications}
              </Link>
            ) : null}
            {storefrontVisible ? (
              <Link to={brandPath(data.slug)} className={buttonClass('outline', 'sm')}>
                Открыть витрину
              </Link>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSettingsOpen((open) => !open)}
            >
              {settingsOpen ? 'Скрыть настройки' : 'Настройки бренда'}
            </Button>
          </div>
        </div>

        {data.description ? (
          <p className="max-w-3xl text-sm leading-6">{data.description}</p>
        ) : (
          <p className="text-sm text-muted">
            Добавьте описание бренда в настройках — оно появится на витрине.
          </p>
        )}
      </header>

      <BrandStatusSection
        status={data.status}
        application={application.data?.application ?? null}
      />
      {application.error ? <ErrorBox error={application.error} /> : null}

      {data.status === 'ACTIVE' ? (
        <OnboardingSummary onboarding={onboarding.data} error={onboarding.error} />
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="На витрине" value={products.data ? storefrontCount : '—'} />
        <StatCard label="Черновики" value={products.data ? draftCount : '—'} />
        <StatCard label="К отправке" value={orders.data ? toShipCount : '—'} />
        <StatCard label="Заказов всего" value={orders.data ? orders.data.length : '—'} />
      </section>
      {orders.error ? <ErrorBox error={orders.error} /> : null}

      {settingsOpen ? (
        <ShopSettingsForm shop={data} onClose={() => setSettingsOpen(false)} />
      ) : null}

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle>Мои товары</SectionTitle>
          <span className="text-sm text-muted">
            {storefrontCount} на витрине · черновиков: {draftCount}
          </span>
        </div>
        <SellerProducts />
      </section>

      <section className="space-y-3">
        <SectionTitle>Новый товар</SectionTitle>
        <p className="text-sm text-muted">
          Черновик появится в списке выше; на витрину он попадёт после публикации.
        </p>
        <ProductForm />
      </section>
    </div>
  );
}

function BrandStatusSection({
  status,
  application,
}: {
  readonly status: ShopStatus;
  readonly application: BrandApplication | null;
}) {
  if (status === 'ACTIVE') {
    return null;
  }
  const editable = canEditApplication(application);

  return (
    <section className="space-y-4">
      <div
        role="status"
        className="rounded-card border border-line bg-card px-4 py-3 text-sm text-ink"
      >
        <p className="font-bold">{STATUS_HINT[status] ?? SHOP_STATUS_LABEL[status]}</p>
      </div>
      {application ? <ApplicationStatus application={application} /> : null}
      {editable ? <BrandApplicationForm application={application} /> : null}
    </section>
  );
}

function StatCard({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string | number;
}) {
  return (
    <div className="rounded-card border border-line bg-paper p-4">
      <div className="label-micro">{label}</div>
      <div className="mt-1 font-display text-3xl font-extrabold tabular-nums">{value}</div>
    </div>
  );
}
