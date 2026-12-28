import { useState, type FormEvent } from 'react';
import type { InvitableShopRole, TeamInvitation, TeamMember } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { SellerNav } from './SellerNav';
import { INVITABLE_SHOP_ROLES, INVITATION_STATUS_LABEL, SHOP_ROLE_LABEL } from './labels';
import {
  useCancelInvitation,
  useInviteMember,
  useRemoveMember,
  useTeam,
  useUpdateMemberRole,
} from './queries';

/**
 * Команда бренда (этап 3.4, `STU-29`): владелец, участники с ролями и приглашения.
 * Доступно владельцу и администратору бренда; лимит P0 — владелец плюс два участника.
 */
export function TeamPage() {
  const team = useTeam();
  const invite = useInviteMember();
  const updateRole = useUpdateMemberRole();
  const remove = useRemoveMember();
  const cancel = useCancelInvitation();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InvitableShopRole>('SHOP_CATALOG');
  const [error, setError] = useState<unknown>(null);

  if (team.isPending) {
    return <PageLoading />;
  }
  if (team.error) {
    return <ErrorBox error={team.error} />;
  }

  const view = team.data;
  const membersCount = view.members.filter((member) => !member.isOwner).length;
  const pendingCount = view.invitations.filter(
    (invitation) => invitation.status === 'PENDING' && !invitation.expired,
  ).length;
  const limitReached = membersCount + pendingCount >= view.limit;

  async function run(action: () => Promise<unknown>): Promise<void> {
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(actionError);
    }
  }

  async function submitInvite(event: FormEvent): Promise<void> {
    event.preventDefault();
    await run(async () => {
      await invite.mutateAsync({ email: email.trim(), role });
      setEmail('');
    });
  }

  return (
    <section className="space-y-6">
      <SellerNav />
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Команда бренда
        </h2>
        <p className="mt-1 text-sm text-muted">
          Участники видят только те разделы кабинета, которые разрешает их роль. Владелец один и
          не удаляется.
        </p>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      <form
        onSubmit={(event) => void submitInvite(event)}
        className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-paper p-5"
      >
        <label className="min-w-56 flex-1 text-sm">
          Email участника
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="manager@example.com"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="text-sm">
          Роль
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as InvitableShopRole)}
            className="mt-1 block rounded-card border border-line px-3 py-2"
          >
            {INVITABLE_SHOP_ROLES.map((item) => (
              <option key={item} value={item}>
                {SHOP_ROLE_LABEL[item]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={invite.isPending || limitReached}>
          {invite.isPending ? 'Отправляем…' : 'Пригласить'}
        </Button>
        <p className="w-full text-xs text-muted">
          Участников: {membersCount} из {view.limit}
          {pendingCount > 0 ? ` · ожидают ответа: ${pendingCount}` : ''}. Приглашение действует 7
          дней, повторное продлевает срок.
        </p>
      </form>

      <div className="space-y-3">
        <h3 className="label-micro">Участники</h3>
        <ul className="space-y-2">
          {view.members.map((member) => (
            <MemberItem
              key={member.accountId}
              member={member}
              pending={updateRole.isPending || remove.isPending}
              onChangeRole={(next) =>
                void run(() => updateRole.mutateAsync({ accountId: member.accountId, role: next }))
              }
              onRemove={() => void run(() => remove.mutateAsync(member.accountId))}
            />
          ))}
        </ul>
      </div>

      {view.invitations.length > 0 ? (
        <div className="space-y-3">
          <h3 className="label-micro">Приглашения</h3>
          <ul className="space-y-2">
            {view.invitations.map((invitation) => (
              <InvitationItem
                key={invitation.id}
                invitation={invitation}
                pending={cancel.isPending}
                onCancel={() => void run(() => cancel.mutateAsync(invitation.id))}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function MemberItem({
  member,
  pending,
  onChangeRole,
  onRemove,
}: {
  readonly member: TeamMember;
  readonly pending: boolean;
  readonly onChangeRole: (role: InvitableShopRole) => void;
  readonly onRemove: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{member.email}</span>
        {member.isOwner ? (
          <Badge tone="ink">владелец</Badge>
        ) : (
          <Badge tone="outline">{SHOP_ROLE_LABEL[member.role]}</Badge>
        )}
      </div>
      {member.isOwner ? (
        <span className="text-xs text-muted">Владельца нельзя удалить или понизить</span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={`Роль ${member.email}`}
            value={member.role}
            disabled={pending}
            onChange={(event) => onChangeRole(event.target.value as InvitableShopRole)}
            className="rounded-card border border-line px-2 py-1 text-sm"
          >
            {INVITABLE_SHOP_ROLES.map((item) => (
              <option key={item} value={item}>
                {SHOP_ROLE_LABEL[item]}
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" disabled={pending} onClick={onRemove}>
            Удалить
          </Button>
        </div>
      )}
    </li>
  );
}

function InvitationItem({
  invitation,
  pending,
  onCancel,
}: {
  readonly invitation: TeamInvitation;
  readonly pending: boolean;
  readonly onCancel: () => void;
}) {
  const expired = invitation.expired || invitation.status === 'EXPIRED';
  const status = expired ? 'EXPIRED' : invitation.status;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{invitation.email}</span>
        <Badge tone="outline">{SHOP_ROLE_LABEL[invitation.role]}</Badge>
        <Badge tone={status === 'PENDING' ? 'signal' : 'outline'}>
          {INVITATION_STATUS_LABEL[status] ?? status}
        </Badge>
        <span className="text-xs text-muted">
          до {new Date(invitation.expiresAt).toLocaleDateString('ru-RU')}
        </span>
      </div>
      {invitation.status === 'PENDING' && !expired ? (
        <Button variant="outline" size="sm" disabled={pending} onClick={onCancel}>
          Отозвать
        </Button>
      ) : null}
    </li>
  );
}

