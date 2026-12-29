import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { getAdminAccount, listAdminAccounts, setAccountStatus } from '../../api/admin';
import type { AccountStatus, AdminAccount, AdminAccountDetail, Role } from '../../api/types';
import { useSession } from '../../app/session';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { roleLabels } from '../profile/roles';

const PAGE_SIZE = 20;

const ACCOUNT_STATUS_LABEL: Readonly<Record<AccountStatus, string>> = {
  ACTIVE: 'Активен',
  BLOCKED: 'Заблокирован',
  DELETED: 'Удалён',
};

const ACCOUNT_STATUS_TONE: Readonly<Record<AccountStatus, BadgeTone>> = {
  ACTIVE: 'outline',
  BLOCKED: 'signal',
  DELETED: 'ink',
};

const ROLE_FILTERS: readonly Role[] = ['BUYER', 'SELLER', 'ADMIN', 'MODERATOR', 'EDITOR'];

interface AccountFilters {
  readonly q?: string;
  readonly status?: AccountStatus;
  readonly role?: Role;
}

function formatDateTime(value: string | null): string {
  if (!value) {
    return '—';
  }
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function rolesText(roles: readonly Role[]): string {
  return roles.length > 0 ? roleLabels(roles).join(', ') : '—';
}

/**
 * Раздел «Покупатели» (этап 5 «Демо v2»): поиск по email, фильтры статуса и роли,
 * список аккаунтов с keyset-пагинацией, карточка с профилем и блокировка/разблокировка.
 * Просмотр доступен `ADMIN` и `MODERATOR`, смена статуса — только `ADMIN`.
 */
export function BuyersPage() {
  const [qDraft, setQDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<'' | AccountStatus>('');
  const [roleDraft, setRoleDraft] = useState<'' | Role>('');
  const [filters, setFilters] = useState<AccountFilters>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const accounts = useInfiniteQuery({
    queryKey: ['admin-accounts', filters] as const,
    queryFn: ({ pageParam }) =>
      listAdminAccounts({
        ...filters,
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
  const items = accounts.data?.pages.flatMap((page) => page.items) ?? [];

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = qDraft.trim();
    setSelectedId(null);
    setFilters({
      ...(q ? { q } : {}),
      ...(statusDraft ? { status: statusDraft } : {}),
      ...(roleDraft ? { role: roleDraft } : {}),
    });
  }

  function resetFilters() {
    setQDraft('');
    setStatusDraft('');
    setRoleDraft('');
    setFilters({});
    setSelectedId(null);
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Покупатели
        </h2>
        <p className="mt-1 text-sm text-muted">
          Аккаунты площадки: покупатели, бренды и команда. Блокировка действует сразу —
          вход и текущие запросы аккаунта отклоняются до разблокировки.
        </p>
      </div>

      <form
        onSubmit={applyFilters}
        className="grid gap-3 rounded-card border border-line bg-paper p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_180px_auto]"
      >
        <label className="block text-sm">
          Поиск по email
          <input
            value={qDraft}
            aria-label="Поиск по email"
            placeholder="anna@example.com"
            maxLength={120}
            onChange={(event) => setQDraft(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Статус
          <select
            value={statusDraft}
            aria-label="Статус"
            onChange={(event) => setStatusDraft(event.target.value as '' | AccountStatus)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          >
            <option value="">Все</option>
            <option value="ACTIVE">Активен</option>
            <option value="BLOCKED">Заблокирован</option>
            <option value="DELETED">Удалён</option>
          </select>
        </label>
        <label className="block text-sm">
          Роль
          <select
            value={roleDraft}
            aria-label="Роль"
            onChange={(event) => setRoleDraft(event.target.value as '' | Role)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          >
            <option value="">Все</option>
            {ROLE_FILTERS.map((role) => (
              <option key={role} value={role}>
                {roleLabels([role])[0]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <Button type="submit">Найти</Button>
          <Button type="button" variant="outline" onClick={resetFilters}>
            Сбросить
          </Button>
        </div>
      </form>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-3">
          {accounts.isPending ? (
            <PageLoading />
          ) : accounts.error ? (
            <ErrorBox error={accounts.error} />
          ) : items.length === 0 ? (
            <EmptyState>Аккаунты не найдены — измените запрос или фильтры.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {items.map((account) => (
                <BuyerRow
                  key={account.id}
                  account={account}
                  selected={account.id === selectedId}
                  onOpen={() => setSelectedId(account.id)}
                />
              ))}
            </ul>
          )}

          {accounts.hasNextPage ? (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void accounts.fetchNextPage()}
                disabled={accounts.isFetchingNextPage}
              >
                {accounts.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
              </Button>
            </div>
          ) : null}
        </div>

        <div>
          {selectedId ? (
            <BuyerDetail accountId={selectedId} />
          ) : (
            <EmptyState>Выберите аккаунт в списке, чтобы открыть карточку.</EmptyState>
          )}
        </div>
      </div>
    </section>
  );
}

interface BuyerRowProps {
  readonly account: AdminAccount;
  readonly selected: boolean;
  readonly onOpen: () => void;
}

/** Строка списка аккаунтов: email, статус, роли, дата регистрации и «Открыть». */
function BuyerRow({ account, selected, onOpen }: BuyerRowProps) {
  return (
    <li
      className={`rounded-card border p-3 ${
        selected ? 'border-ink bg-paper' : 'border-line bg-paper'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-all text-sm font-medium">{account.email}</span>
            <Badge tone={ACCOUNT_STATUS_TONE[account.status]}>
              {ACCOUNT_STATUS_LABEL[account.status]}
            </Badge>
          </div>
          <p className="text-xs text-muted">роли: {rolesText(account.roles)}</p>
          <p className="text-xs text-muted">
            регистрация: {formatDateTime(account.createdAt)}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-label={`Открыть ${account.email}`}
          onClick={onOpen}
        >
          Открыть
        </Button>
      </div>
    </li>
  );
}

/** Карточка аккаунта: профиль, даты, роли и блокировка/разблокировка с подтверждением. */
function BuyerDetail({ accountId }: { readonly accountId: string }) {
  const client = useQueryClient();
  const toast = useToast();
  const { data: session } = useSession();
  const canManage = session?.roles.includes('ADMIN') ?? false;
  const detail = useQuery({
    queryKey: ['admin-account', accountId] as const,
    queryFn: () => getAdminAccount(accountId),
  });
  const [confirming, setConfirming] = useState(false);

  const statusMutation = useMutation({
    mutationFn: (status: 'ACTIVE' | 'BLOCKED') => setAccountStatus(accountId, status),
    onSuccess: async (updated) => {
      toast.success(
        updated.status === 'BLOCKED'
          ? `Аккаунт ${updated.email} заблокирован`
          : `Аккаунт ${updated.email} разблокирован`,
      );
      setConfirming(false);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-accounts'] }),
        client.invalidateQueries({ queryKey: ['admin-account', accountId] }),
      ]);
    },
  });

  if (detail.isPending) {
    return <PageLoading />;
  }
  if (detail.error) {
    return <ErrorBox error={detail.error} />;
  }

  const account: AdminAccountDetail = detail.data;
  const blocking = account.status !== 'BLOCKED';
  const nextStatus: 'ACTIVE' | 'BLOCKED' = blocking ? 'BLOCKED' : 'ACTIVE';

  return (
    <section
      aria-label={`Карточка аккаунта ${account.email}`}
      className="space-y-4 rounded-card border border-line bg-paper p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-all font-display text-lg font-extrabold uppercase tracking-[-0.02em]">
          {account.email}
        </h3>
        <Badge tone={ACCOUNT_STATUS_TONE[account.status]}>
          {ACCOUNT_STATUS_LABEL[account.status]}
        </Badge>
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">Роли</dt>
          <dd>{rolesText(account.roles)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Статус</dt>
          <dd>{ACCOUNT_STATUS_LABEL[account.status]}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Регистрация</dt>
          <dd>{formatDateTime(account.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Последний вход</dt>
          <dd>{formatDateTime(account.lastLoginAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Имя в профиле</dt>
          <dd>{account.profile?.displayName ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Телефон</dt>
          <dd>{account.profile?.phone ?? '—'}</dd>
        </div>
      </dl>

      <div className="text-sm">
        <Link
          to={`/admin/orders?buyerUserId=${encodeURIComponent(account.id)}`}
          className="font-bold underline underline-offset-4 hover:text-signal-strong"
        >
          Заказы покупателя →
        </Link>
      </div>

      {account.status === 'DELETED' ? (
        <p className="text-xs text-muted">
          Удалённый аккаунт не блокируется и не разблокируется.
        </p>
      ) : canManage ? (
        <Button
          variant={blocking ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setConfirming(true)}
        >
          {blocking ? 'Заблокировать' : 'Разблокировать'}
        </Button>
      ) : (
        <p className="text-xs text-muted">
          Изменять статус аккаунта может только администратор.
        </p>
      )}

      {confirming ? (
        <ConfirmDialog
          title={blocking ? 'Заблокировать аккаунт?' : 'Разблокировать аккаунт?'}
          description={
            <p>
              {blocking
                ? `Аккаунт ${account.email} сразу потеряет доступ: вход и текущие запросы будут отклонены до разблокировки.`
                : `Аккаунт ${account.email} снова сможет входить и пользоваться площадкой.`}
            </p>
          }
          confirmLabel={
            blocking ? 'Подтвердить блокировку' : 'Подтвердить разблокировку'
          }
          pending={statusMutation.isPending}
          error={statusMutation.error}
          onConfirm={() => statusMutation.mutate(nextStatus)}
          onCancel={() => {
            setConfirming(false);
            statusMutation.reset();
          }}
        />
      ) : null}
    </section>
  );
}