import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { acceptInvitation, declineInvitation, getInvitation } from '../../api/studio';
import { sessionKey, useSession } from '../../app/session';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';

/**
 * Приглашение в команду бренда (этап 3.4, `AUTH-07`): карточка приглашения, принятие
 * (с входом или регистрацией нового аккаунта) и отказ. Ссылка приходит письмом.
 */
export function InvitationPage() {
  const { token = '' } = useParams();
  const session = useSession();
  const client = useQueryClient();
  const invitation = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => getInvitation(token),
    retry: false,
  });
  const accept = useMutation({
    mutationFn: (password?: string) => acceptInvitation(token, password),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: sessionKey });
    },
  });
  const decline = useMutation({ mutationFn: () => declineInvitation(token) });
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<'accepted' | 'declined' | null>(null);

  if (invitation.isPending) {
    return <PageLoading />;
  }
  if (invitation.error) {
    return <ErrorBox error={invitation.error} />;
  }

  const card = invitation.data;
  const signedIn = Boolean(session.data);
  const sameAccount = session.data?.email === card.email;

  async function submitAccept(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    try {
      await accept.mutateAsync(signedIn ? undefined : password);
      setDone('accepted');
    } catch (acceptError) {
      setError(acceptError);
    }
  }

  async function submitDecline(): Promise<void> {
    setError(null);
    try {
      await decline.mutateAsync();
      setDone('declined');
    } catch (declineError) {
      setError(declineError);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Приглашение в команду бренда
        </h1>
        <p className="mt-1 text-sm text-muted">
          Бренд «{card.shopName}» приглашает вас в команду ARTIMA.
        </p>
      </div>

      <div className="space-y-3 rounded-card border border-line bg-paper p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="ink">{card.roleLabel}</Badge>
          <span className="text-sm text-muted">{card.email}</span>
        </div>
        <p className="text-sm text-muted">
          Приглашение действует до {new Date(card.expiresAt).toLocaleDateString('ru-RU')}.
        </p>

        {done === 'accepted' ? (
          <p role="status" className="text-sm">
            Приглашение принято. Кабинет бренда доступен в разделе{' '}
            <Link to="/seller" className="font-bold underline underline-offset-4">
              «Кабинет бренда»
            </Link>
            .
          </p>
        ) : null}

        {done === 'declined' ? (
          <p role="status" className="text-sm">
            Приглашение отклонено. Доступ к бренду не выдан.
          </p>
        ) : null}

        {done === null ? (
          <form onSubmit={(event) => void submitAccept(event)} className="space-y-3">
            {signedIn ? (
              sameAccount ? (
                <p className="text-sm text-muted">
                  Вы вошли как {card.email} — можно принять приглашение.
                </p>
              ) : (
                <p className="text-sm text-signal-strong">
                  Приглашение выдано на {card.email}, а вы вошли под другим аккаунтом. Выйдите и
                  войдите под нужным email.
                </p>
              )
            ) : (
              <label className="block text-sm">
                Пароль для нового аккаунта
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Минимум 8 символов"
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
                <span className="mt-1 block text-xs text-muted">
                  Аккаунт с этим email уже есть?{' '}
                  <Link
                    to="/login"
                    state={{ from: `/invite/${token}` }}
                    className="underline underline-offset-4"
                  >
                    Войдите
                  </Link>{' '}
                  и откройте ссылку снова.
                </span>
              </label>
            )}

            {error ? <ErrorBox error={error} /> : null}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={accept.isPending}>
                {accept.isPending ? 'Принимаем…' : 'Принять приглашение'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={decline.isPending}
                onClick={() => void submitDecline()}
              >
                {decline.isPending ? 'Отклоняем…' : 'Отклонить'}
              </Button>
            </div>
          </form>
        ) : null}
      </div>

      <p className="text-sm text-muted">
        <Link to="/">← На главную</Link>
      </p>
    </div>
  );
}
