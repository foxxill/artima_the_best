import { useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { categoriesPath } from '../../app/paths';
import { useLogin, useMfaChallenge } from '../../app/session';
import { ErrorBox } from '../../ui/PageState';

const loginSchema = z.object({
  email: z.string().trim().min(3, 'Введите email').email('Некорректный email'),
  password: z.string().min(1, 'Введите пароль'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const login = useLogin();
  const mfa = useMfaChallenge();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<unknown>(null);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const { register, handleSubmit, formState } = useForm<LoginForm>({
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    const parsed = loginSchema.safeParse(values);
    if (!parsed.success) {
      setError(new Error(parsed.error.issues[0]?.message ?? 'Проверьте email и пароль'));
      return;
    }

    try {
      const result = await login.mutateAsync(parsed.data);
      // Включённая 2FA: пароль верный, но сессии ещё нет — нужен код (`AUTH-06`).
      if ('challengeToken' in result) {
        setChallengeToken(result.challengeToken);
        return;
      }
      await navigate(from, { replace: true });
    } catch (submitError) {
      setError(submitError);
    }
  });

  async function submitCode(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!challengeToken) {
      return;
    }
    setError(null);
    try {
      await mfa.mutateAsync({ challengeToken, code: code.trim() });
      await navigate(from, { replace: true });
    } catch (codeError) {
      setError(codeError);
    }
  }

  if (challengeToken) {
    return (
      <div className="mx-auto max-w-md space-y-6">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Двухфакторная проверка
          </h1>
          <p className="mt-1 text-sm text-muted">
            Введите код из приложения-аутентификатора. Если приложения нет под рукой, подойдёт
            резервный код.
          </p>
        </div>

        <form
          key="mfa-code"
          onSubmit={(event) => void submitCode(event)}
          className="space-y-4 rounded-card border border-line bg-paper p-6"
        >
          <label className="block text-sm">
            Код подтверждения
            <input
              type="text"
              inputMode="text"
              autoComplete="one-time-code"
              autoFocus
              placeholder="123456"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2 tracking-[0.3em] uppercase"
            />
          </label>

          {error ? <ErrorBox error={error} /> : null}

          <button
            type="submit"
            disabled={mfa.isPending || code.trim().length < 6}
            className="w-full rounded-card bg-ink px-4 py-2 font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
          >
            {mfa.isPending ? 'Проверяем код…' : 'Подтвердить'}
          </button>

          <button
            type="button"
            onClick={() => {
              setChallengeToken(null);
              setCode('');
              setError(null);
            }}
            className="w-full text-sm text-muted hover:text-ink"
          >
            ← Войти под другим аккаунтом
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Вход в Art Shop</h1>
        <p className="mt-1 text-sm text-muted">
          Войдите, чтобы оформлять заказы и управлять своим брендом.
        </p>
      </div>

      <form
        key="login-credentials"
        onSubmit={onSubmit}
        className="space-y-4 rounded-card border border-line bg-paper p-6"
      >
        <label className="block text-sm">
          Email
          <input
            type="email"
            autoComplete="email"
            placeholder="master@example.com"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('email')}
          />
        </label>

        <label className="block text-sm">
          Пароль
          <input
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('password')}
          />
        </label>

        {error ? <ErrorBox error={error} /> : null}

        <button
          type="submit"
          disabled={formState.isSubmitting || login.isPending}
          className="w-full rounded-card bg-ink px-4 py-2 font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
        >
          {formState.isSubmitting || login.isPending ? 'Входим…' : 'Войти'}
        </button>

        <p className="text-sm text-muted">
          Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
        </p>
      </form>

      <p className="text-sm text-muted">
        <Link to={categoriesPath()}>← Вернуться в каталог</Link>
      </p>
    </div>
  );
}
