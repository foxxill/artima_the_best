import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { categoriesPath } from '../../app/paths';
import { useRegister } from '../../app/session';
import { ErrorBox } from '../../ui/PageState';

const registerSchema = z
  .object({
    email: z.string().trim().min(3, 'Введите email').email('Некорректный email'),
    password: z
      .string()
      .min(8, 'Пароль должен быть не короче 8 символов')
      .max(128, 'Пароль должен быть не длиннее 128 символов'),
    confirmPassword: z.string().min(1, 'Повторите пароль'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Пароли не совпадают',
    path: ['confirmPassword'],
  });

type RegisterForm = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const registration = useRegister();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, formState } = useForm<RegisterForm>({
    defaultValues: { email: '', password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    const parsed = registerSchema.safeParse(values);
    if (!parsed.success) {
      setError(new Error(parsed.error.issues[0]?.message ?? 'Проверьте данные'));
      return;
    }

    try {
      await registration.mutateAsync({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      await navigate('/', { replace: true });
    } catch (submitError) {
      setError(submitError);
    }
  });

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Регистрация в Art Shop</h1>
        <p className="mt-1 text-sm text-muted">
          Создайте аккаунт покупателя. Бренд можно открыть позже в личном кабинете.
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
            autoComplete="new-password"
            placeholder="Минимум 8 символов"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('password')}
          />
        </label>

        <label className="block text-sm">
          Повторите пароль
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Ещё раз"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            {...register('confirmPassword')}
          />
        </label>

        {error ? <ErrorBox error={error} /> : null}

        <button
          type="submit"
          disabled={formState.isSubmitting || registration.isPending}
          className="w-full rounded-card bg-ink px-4 py-2 font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
        >
          {formState.isSubmitting || registration.isPending ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
        </button>

        <p className="text-sm text-muted">
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </p>
      </form>

      <p className="text-sm text-muted">
        <Link to={categoriesPath()}>← Вернуться в каталог</Link>
      </p>
    </div>
  );
}
