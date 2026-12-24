import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { useLogin } from '../../app/session';
import { ErrorBox } from '../../ui/PageState';

const loginSchema = z.object({
  email: z.string().trim().min(3, 'Введите email').email('Некорректный email'),
  password: z.string().min(1, 'Введите пароль'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<unknown>(null);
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
      await login.mutateAsync(parsed.data);
      await navigate(from, { replace: true });
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Вход в Art Shop</h1>
        <p className="mt-1 text-sm text-muted">
          Войдите, чтобы оформлять заказы и управлять своей мастерской.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-line bg-paper p-6">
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
        <Link to="/catalog">← Вернуться в каталог</Link>
      </p>
    </div>
  );
}
