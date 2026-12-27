import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { NotificationPreferences, NotificationType } from '../../api/types';
import { useSession } from '../../app/session';
import { ErrorBox, PageLoading, SectionTitle, EmptyState } from '../../ui/PageState';
import {
  useMarkNotificationsSeen,
  useNotifications,
  useUpdateNotificationPreferences,
} from '../notifications/queries';

const TYPE_LABEL: Readonly<Record<NotificationType, string>> = {
  newProduct: 'Новинка бренда',
  orderStatus: 'Статус заказа',
  backInStock: 'Снова в наличии',
  newOrder: 'Заказ бренда',
};

const PREFERENCE_LABEL: Readonly<Record<keyof NotificationPreferences, string>> = {
  newProduct: 'Новинки брендов, на которые я подписан',
  orderStatus: 'Статусы моих заказов',
  backInStock: 'Возврат в наличие товаров из избранного',
  newOrder: 'Оплаченные заказы моей мастерской',
};

/**
 * Лента уведомлений (этап 4 «Кабинеты v1»): события собираются из данных владельцев,
 * поэтому отдельной «прочитанности» нет — открытие страницы двигает `lastSeenAt`.
 */
export function NotificationsPage() {
  const session = useSession();
  const notifications = useNotifications();
  const markSeen = useMarkNotificationsSeen();
  const preferences = useUpdateNotificationPreferences();
  const markedRef = useRef(false);
  const { mutate: markSeenMutate } = markSeen;

  // Отмечаем просмотр один раз за открытие страницы: сам `GET` отметку не двигает.
  useEffect(() => {
    if (!notifications.data || markedRef.current) {
      return;
    }
    markedRef.current = true;
    markSeenMutate();
  }, [notifications.data, markSeenMutate]);

  const isSeller = session.data?.roles.includes('SELLER') ?? false;
  const settings = notifications.data?.preferences;

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">Уведомления</h1>
        <p className="text-sm text-muted">
          События по вашим подпискам, заказам и мастерской за последние 30 дней.
        </p>
      </header>

      {notifications.isPending ? <PageLoading /> : null}
      {notifications.error ? <ErrorBox error={notifications.error} /> : null}

      {notifications.data && notifications.data.items.length === 0 ? (
        <EmptyState>
          Пока событий нет. Подпишитесь на бренды, добавьте товары в избранное или оформите
          заказ — новости появятся здесь.
        </EmptyState>
      ) : null}

      {notifications.data && notifications.data.items.length > 0 ? (
        <ul className="space-y-2">
          {notifications.data.items.map((item) => (
            <li key={item.id} className="rounded-card border border-line bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  {TYPE_LABEL[item.type]}
                </span>
                <span className="text-xs text-muted">
                  {new Date(item.createdAt).toLocaleString('ru-RU', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
              </div>
              <Link to={item.link} className="mt-1 block font-medium text-ink">
                {item.title}
              </Link>
              {item.body ? <p className="mt-0.5 text-sm text-muted">{item.body}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}

      <section className="space-y-3">
        <SectionTitle>Настройки</SectionTitle>
        <p className="text-sm text-muted">
          Выключенные события не показываются в ленте и не попадают в счётчик.
        </p>
        {settings ? (
          <ul className="space-y-2">
            {PREFERENCE_KEYS.filter((key) => key !== 'newOrder' || isSeller).map((key) => (
              <li
                key={key}
                className="flex items-center justify-between gap-3 rounded-card border border-line bg-paper px-4 py-3"
              >
                <span className="text-sm">{PREFERENCE_LABEL[key]}</span>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    aria-label={PREFERENCE_LABEL[key]}
                    checked={settings[key]}
                    disabled={preferences.isPending}
                    onChange={(event) =>
                      preferences.mutate({ [key]: event.target.checked } as Partial<NotificationPreferences>)
                    }
                    className="h-4 w-4"
                  />
                  <span className="text-muted">{settings[key] ? 'вкл' : 'выкл'}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}
        {preferences.error ? <ErrorBox error={preferences.error} /> : null}
        {isSeller ? (
          <p className="text-xs text-muted">
            События покупателя и бренда приходят в одну ленту: письма и push не отправляются.
          </p>
        ) : null}
      </section>
    </section>
  );
}

const PREFERENCE_KEYS: readonly (keyof NotificationPreferences)[] = [
  'newProduct',
  'orderStatus',
  'backInStock',
  'newOrder',
];
