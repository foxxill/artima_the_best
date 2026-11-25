import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { getProfile, updateProfile, type ProfilePatch } from '../../api/profile';
import { useSession } from '../../app/session';
import { ErrorBox, PageLoading } from '../../ui/PageState';

interface ProfileForm {
  displayName: string;
  phone: string;
  avatarUrl: string;
}

export function ProfilePage() {
  const session = useSession();
  const client = useQueryClient();
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  const { register, handleSubmit, reset, formState } = useForm<ProfileForm>({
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
      setSaved(true);
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSaved(false);
    setError(null);
    const patch: ProfilePatch = {
      displayName: values.displayName.trim() === '' ? null : values.displayName.trim(),
      phone: values.phone.trim() === '' ? null : values.phone.trim(),
      avatarUrl: values.avatarUrl.trim() === '' ? null : values.avatarUrl.trim(),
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

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Профиль</h1>
        <p className="mt-1 text-sm text-stone-500">
          {session.data?.email}
          {session.data ? ` · роли: ${session.data.roles.join(', ')}` : ''}
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-stone-200 bg-white p-6">
        <label className="block text-sm">
          Имя
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="Как к вам обращаться"
            {...register('displayName')}
          />
        </label>

        <label className="block text-sm">
          Телефон
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="+7 900 000-00-00"
            {...register('phone')}
          />
        </label>

        <label className="block text-sm">
          Ссылка на аватар
          <input
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
            placeholder="https://example.com/avatar.png"
            {...register('avatarUrl')}
          />
        </label>

        {error ? <ErrorBox error={error} /> : null}
        {saved ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            Профиль сохранён.
          </p>
        ) : null}

        <button
          type="submit"
          disabled={mutation.isPending || formState.isSubmitting}
          className="rounded-md bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700 disabled:opacity-50"
        >
          {mutation.isPending ? 'Сохраняем…' : 'Сохранить'}
        </button>
      </form>
    </div>
  );
}
