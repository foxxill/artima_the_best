import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { disableMfa, setupMfa, verifyMfa } from '../../api/auth';
import type { MfaSetup } from '../../api/types';
import { sessionKey, useSession } from '../../app/session';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';

/**
 * Двухфакторная проверка аккаунта (`AUTH-06`, `ACCF-04`, этап 3.5): подключение
 * приложения-аутентификатора по `otpauth://`-ссылке, подтверждение кода, показ
 * резервных кодов один раз и отключение по действующему коду.
 */
export function MfaPage() {
  const session = useSession();
  const client = useQueryClient();
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<readonly string[] | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<unknown>(null);

  const start = useMutation({ mutationFn: setupMfa });
  const verify = useMutation({ mutationFn: verifyMfa });
  const disable = useMutation({ mutationFn: disableMfa });

  if (session.isPending) {
    return <PageLoading />;
  }

  const account = session.data;
  if (!account) {
    return <ErrorBox error={new Error('Требуется вход')} />;
  }
  const mfa = account.mfa;

  async function begin(): Promise<void> {
    setError(null);
    try {
      setSetup(await start.mutateAsync());
      setCode('');
    } catch (startError) {
      setError(startError);
    }
  }

  async function submitVerify(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    try {
      const result = await verify.mutateAsync(code.trim());
      setRecoveryCodes(result.recoveryCodes);
      setSetup(null);
      setCode('');
      await client.invalidateQueries({ queryKey: sessionKey });
    } catch (verifyError) {
      setError(verifyError);
    }
  }

  async function submitDisable(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    try {
      await disable.mutateAsync(code.trim());
      setCode('');
      await client.invalidateQueries({ queryKey: sessionKey });
    } catch (disableError) {
      setError(disableError);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Двухфакторная проверка
        </h1>
        <p className="mt-1 text-sm text-muted">
          Код из приложения-аутентификатора защищает вход, даже если пароль узнали.
        </p>
      </div>

      <div className="space-y-2">
        <Badge tone={mfa.enabled ? 'ink' : 'outline'}>
          {mfa.enabled ? '2FA включена' : '2FA выключена'}
        </Badge>
        {mfa.required ? (
          <p className="text-sm text-signal-strong">
            Для вашей роли двухфакторная проверка обязательна — без неё закрыты критичные разделы.
          </p>
        ) : null}
      </div>
{recoveryCodes ? (
        <section className="space-y-3 rounded-card border border-line bg-paper p-6">
          <h2 className="font-display text-lg font-semibold">Резервные коды</h2>
          <p className="text-sm text-muted">
            Сохраните коды в надёжном месте: они показываются один раз и заменяют код из приложения.
          </p>
          <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
            {recoveryCodes.map((recoveryCode) => (
              <li key={recoveryCode}>{recoveryCode}</li>
            ))}
          </ul>
          <p role="status" className="text-sm">
            Двухфакторная проверка включена.
          </p>
          <Link to="/account/security" className="text-sm font-medium">
            Перейти к безопасности аккаунта →
          </Link>
        </section>
      ) : null}

      {!recoveryCodes && mfa.enabled ? (
        <section className="space-y-3 rounded-card border border-line bg-paper p-6">
          <p className="text-sm text-muted">Осталось резервных кодов: {mfa.recoveryCodesLeft}.</p>
          {mfa.required ? (
            <p className="text-sm text-muted">
              Отключить проверку нельзя: она обязательна для вашей роли.
            </p>
          ) : (
            <form onSubmit={(event) => void submitDisable(event)} className="space-y-3">
              <label className="block text-sm">
                Код для отключения
                <input
                  type="text"
                  autoComplete="one-time-code"
                  placeholder="123456 или XXXXX-XXXXX"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2 uppercase"
                />
              </label>
              <Button
                type="submit"
                variant="outline"
                disabled={disable.isPending || code.trim().length < 6}
              >
                {disable.isPending ? 'Отключаем…' : 'Отключить 2FA'}
              </Button>
            </form>
          )}
        </section>
      ) : null}
{!recoveryCodes && !mfa.enabled && setup ? (
        <section className="space-y-3 rounded-card border border-line bg-paper p-6">
          <h2 className="font-display text-lg font-semibold">Подключение приложения</h2>
          <p className="text-sm text-muted">
            Добавьте ключ в приложение-аутентификатор (Google Authenticator, 1Password, Aegis) или
            откройте ссылку на телефоне:
          </p>
          <p className="break-all rounded-card border border-line bg-white/60 px-3 py-2 font-mono text-xs">
            {setup.otpauthUri}
          </p>
          <p className="text-sm text-muted">
            Ключ для ручного ввода:{' '}
            <span className="font-mono tracking-widest">{setup.secret}</span>
          </p>

          <form onSubmit={(event) => void submitVerify(event)} className="space-y-3">
            <label className="block text-sm">
              Код из приложения
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-3 py-2 tracking-[0.3em]"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={verify.isPending || code.trim().length < 6}>
                {verify.isPending ? 'Проверяем…' : 'Подтвердить и включить'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void begin()}
                disabled={start.isPending}
              >
                Новый ключ
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {!recoveryCodes && !mfa.enabled && !setup ? (
        <section className="space-y-3 rounded-card border border-line bg-paper p-6">
          <p className="text-sm text-muted">
            Проверка включается за два шага: подключить приложение и подтвердить код.
          </p>
          <Button type="button" onClick={() => void begin()} disabled={start.isPending}>
            {start.isPending ? 'Готовим ключ…' : 'Включить 2FA'}
          </Button>
        </section>
      ) : null}

      {error ? <ErrorBox error={error} /> : null}

      <p className="text-sm text-muted">
        <Link to="/account/security">← Безопасность аккаунта</Link>
      </p>
    </div>
  );
}