import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { listStaff, setStaffRoles } from '../../api/admin';
import type { StaffRole } from '../../api/types';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ROLE_LABEL, roleLabels } from '../profile/roles';

const STAFF_ROLE_OPTIONS: readonly StaffRole[] = ['ADMIN', 'MODERATOR', 'EDITOR'];

/** Команда: список сотрудников и назначение staff-ролей по email. Только для `ADMIN`. */
export function StaffPage() {
  const client = useQueryClient();
  const staff = useQuery({ queryKey: ['admin-staff'], queryFn: listStaff });
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: setStaffRoles,
    onSuccess: async (member) => {
      setSaved(`Роли для ${member.email} сохранены`);
      // `session` — на случай, если админ изменил свои же роли: меню и вкладки обновятся.
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-staff'] }),
        client.invalidateQueries({ queryKey: ['session'] }),
      ]);
    },
  });

  function toggleRole(role: StaffRole) {
    setRoles((current) =>
      current.includes(role) ? current.filter((item) => item !== role) : [...current, role],
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(null);
    try {
      await mutation.mutateAsync({ email: email.trim(), roles });
      setEmail('');
      setRoles([]);
    } catch (submitError) {
      setError(submitError);
    }
  }

  if (staff.isPending) {
    return <PageLoading />;
  }
  if (staff.error) {
    return <ErrorBox error={staff.error} />;
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-card border border-line bg-paper p-6">
        <div>
          <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
            Роли сотрудника
          </h2>
          <p className="mt-1 text-sm text-muted">
            Укажите email зарегистрированного аккаунта и набор ролей. Изменения действуют
            сразу, перевыпуск входа не нужен; роли «Покупатель» и «Бренд» сохраняются.
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm">
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="name@example.com"
            />
          </label>

          <fieldset className="space-y-2">
            <legend className="text-sm">Роли команды</legend>
            <div className="flex flex-wrap gap-4">
              {STAFF_ROLE_OPTIONS.map((role) => (
                <label key={role} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={roles.includes(role)}
                    onChange={() => toggleRole(role)}
                  />
                  {ROLE_LABEL[role]}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted">
              Пустой набор снимает все роли команды: аккаунт остаётся покупателем или брендом.
            </p>
          </fieldset>

          {error ? <ErrorBox error={error} /> : null}
          {saved ? (
            <p role="status" className="text-sm text-muted">
              {saved}
            </p>
          ) : null}

          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Сохранение…' : 'Сохранить роли'}
          </Button>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Команда
        </h2>
        {staff.data.length === 0 ? (
          <EmptyState>Сотрудников пока нет. Назначьте первую роль по email выше.</EmptyState>
        ) : (
          <ul className="divide-y divide-line rounded-card border border-line bg-paper">
            {staff.data.map((member) => (
              <li
                key={member.userId}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <span className="text-sm font-medium">{member.email}</span>
                <span className="flex flex-wrap gap-1.5">
                  {roleLabels(member.roles).map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-line bg-white/60 px-2.5 py-0.5 text-xs font-medium"
                    >
                      {label}
                    </span>
                  ))}
                </span>
                <button
                  type="button"
                  className="ml-auto text-xs text-muted underline underline-offset-2 hover:text-ink"
                  onClick={() => {
                    setEmail(member.email);
                    setRoles([...member.roles]);
                  }}
                >
                  Изменить
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
