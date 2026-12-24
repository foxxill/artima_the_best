import type { Role } from '../../api/types';

export const ROLE_LABEL: Readonly<Record<Role, string>> = {
  BUYER: 'Покупатель',
  SELLER: 'Бренд',
  ADMIN: 'Администратор',
  MODERATOR: 'Модератор',
  EDITOR: 'Редактор',
};

/** Роли команды: доступ в админку. */
export const STAFF_ROLES: readonly Role[] = ['ADMIN', 'MODERATOR', 'EDITOR'];

export const roleLabels = (roles: readonly Role[]): string[] =>
  roles.map((role) => ROLE_LABEL[role]);

export const isStaff = (roles: readonly Role[] | undefined): boolean =>
  (roles ?? []).some((role) => STAFF_ROLES.includes(role));
