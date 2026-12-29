import { Link } from 'react-router';
import { useSession } from '../../app/session';
import { Badge } from '../../ui/Badge';
import { PageLoading } from '../../ui/PageState';

/**
 * Безопасность аккаунта (`ACC-19`, этап 3.5): состояние двухфакторной проверки и
 * переход к её настройке. Смена пароля и список активных сессий — этап 13.1.
 */
export function AccountSecurityPage() {
  const { data: session, isPending } = useSession();

  if (isPending) {
    return <PageLoading />;
  }

  const mfa = session?.mfa;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Безопасность аккаунта
        </h1>
        <p className="mt-1 text-sm text-muted">Защита входа в аккаунт ARTIMA.</p>
      </div>

      <section className="space-y-3 rounded-card border border-line bg-paper p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-semibold">Двухфакторная проверка</h2>
          <Badge tone={mfa?.enabled ? 'ink' : 'outline'}>
            {mfa?.enabled ? 'включена' : 'выключена'}
          </Badge>
        </div>

        {mfa?.enabled ? (
          <p className="text-sm text-muted">
            Осталось резервных кодов: {mfa.recoveryCodesLeft}.
          </p>
        ) : (
          <p className="text-sm text-muted">
            Код из приложения-аутентификатора подтверждает вход вместе с паролем.
          </p>
        )}

        {mfa?.required ? (
          <p className="text-sm text-signal-strong">
            Для вашей роли проверка обязательна — без неё закрыты критичные разделы.
          </p>
        ) : null}

        <Link to="/2fa" className="text-sm font-medium">
          {mfa?.enabled ? 'Управлять 2FA →' : 'Включить 2FA →'}
        </Link>
      </section>

      <section className="space-y-2 rounded-card border border-dashed border-line bg-white/50 p-6 text-sm text-muted">
        <h2 className="font-display text-lg font-semibold text-ink">Пароль и сессии</h2>
        <p>
          Смена пароля и список активных сессий с завершением появятся в этапе 13.1 —
          «Сессии и безопасность аккаунта».
        </p>
      </section>
    </div>
  );
}