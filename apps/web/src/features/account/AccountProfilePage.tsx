import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { getProfile, updateProfile, type ProfilePatch } from '../../api/profile';
import { categoriesPath } from '../../app/paths';
import { useSession } from '../../app/session';
import { formatMinor } from '../../lib/money';
import { Button, buttonClass } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { OrderStatusBadge } from '../orders/OrderStatusBadge';
import { useOrders } from '../orders/queries';
import { roleLabels } from '../profile/roles';

interface ProfileForm {
  displayName: string;
  phone: string;
  avatarUrl: string;
}

type ProfileField = keyof ProfileForm;

/** Ограничения зеркалят `update-profile.dto.ts` на API; пустая строка означает «очистить». */
const profileSchema = z.object({
  displayName: z.string().trim().max(80, 'Имя не длиннее 80 символов'),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value.length === 0 || /^\+?[0-9 ()-]{7,20}$/.test(value),
      'Телефон: цифры, пробел, скобки и дефис',
    ),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (value) => value.length === 0 || z.httpUrl().safeParse(value).success,
      'Ссылка на аватар: http(s)-адрес',
    ),
});

const FIELD_IDS: Record<ProfileField, string> = {
  displayName: 'profile-display-name',
  phone: 'profile-phone',
  avatarUrl: 'profile-avatar-url',
};

export function AccountProfilePage() {
  const session = useSession();
  const client = useQueryClient();
  const toast = useToast();
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });
  const orders = useOrders();
  const [error, setError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ProfileField, string>>>({});

  const { register, handleSubmit, reset, formState, setFocus } = useForm<ProfileForm>({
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
      toast.success('Профиль сохранён');
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);

    const parsed = profileSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<ProfileField, string>> = {};
      const order: readonly ProfileField[] = ['displayName', 'phone', 'avatarUrl'];
      for (const field of order) {
        const issue = parsed.error.issues.find((item) => item.path[0] === field);
        if (issue) {
          nextErrors[field] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      const first = order.find((field) => nextErrors[field] !== undefined);
      if (first) {
        setFocus(first);
      }
      return;
    }

    setFieldErrors({});
    const patch: ProfilePatch = {
      displayName: parsed.data.displayName === '' ? null : parsed.data.displayName,
      phone: parsed.data.phone === '' ? null : parsed.data.phone,
      avatarUrl: parsed.data.avatarUrl === '' ? null : parsed.data.avatarUrl,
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
            <Link to="/account/orders" className={buttonClass('primary', 'sm')}>
              Мои заказы
            </Link>
            <Link to="/seller" className={buttonClass('outline', 'sm')}>
              {isSeller ? 'Кабинет бренда' : 'Стать брендом'}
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
              указывается отдельно для каждого бренда.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <label className="block text-sm" htmlFor={FIELD_IDS.displayName}>
              Имя
              <input
                id={FIELD_IDS.displayName}
                autoComplete="name"
                aria-invalid={fieldErrors.displayName ? true : undefined}
                aria-describedby={
                  fieldErrors.displayName ? `${FIELD_IDS.displayName}-error` : undefined
                }
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="Как к вам обращаться"
                {...register('displayName')}
              />
              {fieldErrors.displayName ? (
                <span
                  id={`${FIELD_IDS.displayName}-error`}
                  className="mt-1 block text-xs font-medium text-signal-strong"
                >
                  {fieldErrors.displayName}
                </span>
              ) : (
                <span className="mt-1 block text-xs text-muted">
                  Имя видит бренд в заказе и вы — в кабинете.
                </span>
              )}
            </label>

            <label className="block text-sm" htmlFor={FIELD_IDS.phone}>
              Телефон
              <input
                id={FIELD_IDS.phone}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                aria-invalid={fieldErrors.phone ? true : undefined}
                aria-describedby={fieldErrors.phone ? `${FIELD_IDS.phone}-error` : undefined}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="+7 900 000-00-00"
                {...register('phone')}
              />
              {fieldErrors.phone ? (
                <span
                  id={`${FIELD_IDS.phone}-error`}
                  className="mt-1 block text-xs font-medium text-signal-strong"
                >
                  {fieldErrors.phone}
                </span>
              ) : null}
            </label>

            <label className="block text-sm" htmlFor={FIELD_IDS.avatarUrl}>
              Ссылка на аватар
              <input
                id={FIELD_IDS.avatarUrl}
                type="url"
                inputMode="url"
                autoComplete="url"
                aria-invalid={fieldErrors.avatarUrl ? true : undefined}
                aria-describedby={
                  fieldErrors.avatarUrl ? `${FIELD_IDS.avatarUrl}-error` : undefined
                }
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
                placeholder="https://example.com/avatar.png"
                {...register('avatarUrl')}
              />
              {fieldErrors.avatarUrl ? (
                <span
                  id={`${FIELD_IDS.avatarUrl}-error`}
                  className="mt-1 block text-xs font-medium text-signal-strong"
                >
                  {fieldErrors.avatarUrl}
                </span>
              ) : (
                <span className="mt-1 block text-xs text-muted">
                  Пока аватар задаётся ссылкой на изображение.
                </span>
              )}
            </label>

            {error ? <ErrorBox error={error} /> : null}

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
              Заказы собраны по брендам: у каждого свой статус, доставка и
              отправка.
            </p>
            <Link to="/account/orders" className="inline-block text-sm font-medium">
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
          <Link to="/account/orders" className="text-sm">
            Все заказы →
          </Link>
        </div>

        {orders.isPending ? <p className="text-sm text-muted">Загружаем заказы…</p> : null}
        {orders.error ? <ErrorBox error={orders.error} /> : null}
        {!orders.isPending && !orders.error && recentOrders.length === 0 ? (
          <EmptyState>
            Заказов пока нет. <Link to={categoriesPath()}>Перейти в каталог →</Link>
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
                      {order.sellerContacts?.name ?? 'Бренд'} ·{' '}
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
