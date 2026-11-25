import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { useLogin } from '../../app/session';
import { ErrorBox } from '../../ui/PageState';

const loginSchema = z.object({
  email: z.string().trim().min(3, 'Введите email').email('Некорректный email'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, formState } = useForm<LoginForm>({
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    const parsed = loginSchema.safeParse(values);
    if (!parsed.success) {
      setError(new Error(parsed.error.issues[0]?.message ?? 'Проверьте email'));
      return;
    }

    try {
      await login.mutateAsync(parsed.data.email);
      await navigate(from, { replace: true });
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Вход в Art Shop</h1>
        <p className="mt-1 text-sm text-stone-500">
          В MVP вход по email без пароля: аккаунт создаётся при первом входе, токен живёт в
          httpOnly cookie.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-stone-200 bg-white p-6">
        <label className="block text-sm">
          Email
          <input
            type="email"
            autoComplete="email"
            placeholder="master@example.com"
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            {...register('email')}
          />
        </label>

        {error ? <ErrorBox error={error} /> : null}

        <button
          type="submit"
          disabled={formState.isSubmitting || login.isPending}
          className="w-full rounded-md bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700 disabled:opacity-50"
        >
          {formState.isSubmitting || login.isPending ? 'Входим…' : 'Войти'}
        </button>

        <p className="text-xs text-stone-500">
          Продолжая, вы соглашаетесь с правилами демо-стенда. Настоящие пароли и оплата появятся
          после MVP.
        </p>
      </form>

      <p className="text-sm text-stone-500">
        <Link to="/">← Вернуться в каталог</Link>
      </p>
    </div>
  );
}
