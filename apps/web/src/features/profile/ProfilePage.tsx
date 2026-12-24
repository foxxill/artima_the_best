import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { getProfile, updateProfile, type ProfilePatch } from '../../api/profile';
import { useSession } from '../../app/session';
import { formatMinor } from '../../lib/money';
import { Button, buttonClass } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { OrderStatusBadge } from '../orders/OrderStatusBadge';
import { useOrders } from '../orders/queries';
import { AccountNav } from './AccountNav';
import { roleLabels } from './roles';

interface ProfileForm {
  displayName: string;
  phone: string;
  avatarUrl: string;
}

export function ProfilePage() {
  const session = useSession();
  const client = useQueryClient();
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });
  const orders = useOrders();
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  const { register, handleSubmit, reset, formState } = useForm<ProfileForm>({
    defaultValues: { displayName: '', phone: '', avatarUrl: '' },
  });

  useEffect(() => {
    if (profileQuery.data) {
      reset({
        displayName: profileQuery.data.displayName ?? '',
        phone: profileQuery.data.phone ?? '',
        avatarUrl: profileQuery.data.avatarUrl ?? '',
      });
    }
  }, [profileQuery.data, reset]);

  const mutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: (updated) => {
      client.setQueryData(['profile'], updated);
      setSaved(true);
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSaved(false);
    setError(null);
    const patch: ProfilePatch = {
      displayName: values.displayName.trim() === '' ? null : values.displayName.trim(),
      phone: values.phone.trim() === '' ? null : values.phone.trim(),
      avatarUrl: values.avatarUrl.trim() === '' ? null : values.avatarUrl.trim(),
    };

    try {
      await mutation.mutateAsync(patch);
    } catch (submitError) {
      setError(submitError);
    }
  });

  if (profileQuery.isPending) {
    return <PageLoading />;
  }
  if (profileQuery.error) {
    return <ErrorBox error={profileQuery.error} />;
  }

  const profile = profileQuery.data;
  const email = session.data?.email ?? '';
  const displayName = profile.displayName?.trim() || email.split('@')[0] || 'Профиль';
  const isSeller = session.data?.roles.includes('SELLER') ?? false;
  const recentOrders = (orders.data ?? []).slice(0, 3);

  return (
    <div className="space-y-6">
      <AccountNav />

      <section className="rounded-card border border-line bg-paper p-6">
        <div className="flex flex-wrap items-start gap-5">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full bg-ink text-2xl font-extrabold text-paper">
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span>{profileInitials(displayName, email)}</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <p className="label-micro">Личный кабинет</p>
            <h1 className="truncate font-display text-3xl font-extrabold tracking-[-0.03em]">
              {displayName}
            </h1>
            <p className="text-sm text-muted">{email}</p>
            <div className="flex flex-wrap gap-1.5 pt-2">
              {roleLabels(session.data?.roles ?? []).map((label) => (
                <span
                  key={label}
                  className="rounded-full border border-line bg-white/60 px-2.5 py-0.5 text-xs font-medium"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/orders" className={buttonClass('primary', 'sm')}>
              Мои заказы
            </Link>
            <Link to="/seller" className={buttonClass('outline', 'sm')}>
              {isSeller ? 'Кабинет автора' : 'Стать автором'}
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-4 rounded-card border border-line bg-paper p-6">
          <div>
            <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
              Личные данные
            </h2>
            <p className="mt-1 text-sm text-muted">
              Имя и телефон подставляются в оформление заказа. Адрес доставки
              указывается отдельно для каждой мастерской.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <label className="block text-sm">
              Имя
              <input
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="Как к вам обращаться"
                {...register('displayName')}
              />
              <span className="mt-1 block text-xs text-muted">
                Имя видит мастерская в заказе и вы — в кабинете.
              </span>
            </label>

            <label className="block text-sm">
              Телефон
              <input
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="+7 900 000-00-00"
                {...register('phone')}
              />
            </label>

            <label className="block text-sm">
              Ссылка на аватар
              <input
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="https://example.com/avatar.png"
                {...register('avatarUrl')}
              />
              <span className="mt-1 block text-xs text-muted">
                Пока аватар задаётся ссылкой на изображение.
              </span>
            </label>

            {error ? <ErrorBox error={error} /> : null}
            {saved ? (
              <p className="rounded-card border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                Профиль сохранён.
              </p>
            ) : null}

            <Button
              type="submit"
              size="sm"
              disabled={mutation.isPending || formState.isSubmitting}
            >
              {mutation.isPending ? 'Сохраняем…' : 'Сохранить'}
            </Button>
          </form>
        </section>

        <aside className="space-y-4">
          <section className="space-y-3 rounded-card border border-line bg-paper p-5 text-sm">
            <h2 className="font-display text-lg font-extrabold uppercase tracking-[-0.02em]">
              Аккаунт
            </h2>
            <div>
              <div className="label-micro">Email</div>
              <div className="mt-0.5 break-all">{email}</div>
            </div>
            <div>
              <div className="label-micro">Роли</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {roleLabels(session.data?.roles ?? []).map((label) => (
                  <span
                    key={label}
                    className="rounded-full border border-line px-2.5 py-0.5 text-xs"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
            <p className="border-t border-line pt-3 text-xs text-muted">
              Вход по email и паролю. Смена пароля и подтверждение почты появятся
              на следующем этапе.
            </p>
          </section>

          <section className="space-y-2 rounded-card border border-line bg-paper p-5 text-sm">
            <h2 className="font-display text-lg font-extrabold uppercase tracking-[-0.02em]">
              Покупки
            </h2>
            <p className="text-muted">
              Заказы собраны по мастерским: у каждой свой статус, доставка и
              отправка.
            </p>
            <Link to="/orders" className="inline-block text-sm font-medium">
              Перейти к заказам →
            </Link>
          </section>
        </aside>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
            Последние заказы
          </h2>
          <Link to="/orders" className="text-sm">
            Все заказы →
          </Link>
        </div>

        {orders.isPending ? <p className="text-sm text-muted">Загружаем заказы…</p> : null}
        {orders.error ? <ErrorBox error={orders.error} /> : null}
        {!orders.isPending && !orders.error && recentOrders.length === 0 ? (
          <EmptyState>
            Заказов пока нет. <Link to="/catalog">Перейти в каталог →</Link>
          </EmptyState>
        ) : null}
        {recentOrders.length > 0 ? (
          <div className="space-y-2">
            {recentOrders.map((order) => (
              <Link
                key={order.id}
                to={`/orders/${order.id}`}
                className="block rounded-card border border-line bg-paper p-4 no-underline hover:border-ink/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="font-medium">{order.number}</div>
                    <div className="text-sm text-muted">
                      {order.sellerContacts?.name ?? 'Мастерская'} ·{' '}
                      {new Date(order.createdAt).toLocaleDateString('ru-RU')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <OrderStatusBadge status={order.status} />
                    <span className="font-semibold tabular-nums">
                      {formatMinor(order.totalMinor)}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function profileInitials(displayName: string, email: string): string {
  const source = displayName.trim() || email.split('@')[0] || 'A';
  return (
    source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'A'
  );
}
