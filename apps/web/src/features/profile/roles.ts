import type { Role } from '../../api/types';

export const ROLE_LABEL: Readonly<Record<Role, string>> = {
  BUYER: 'Покупатель',
  SELLER: 'Автор',
  ADMIN: 'Администратор',
};

export const roleLabels = (roles: readonly Role[]): string[] =>
  roles.map((role) => ROLE_LABEL[role]);
