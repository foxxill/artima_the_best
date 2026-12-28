/**
 * Требование 2FA по ролям (этап 3.5, `ACCF-04`, `D-16`): роли из `MFA_ENFORCED_ROLES`
 * обязаны держать проверку включённой. Роль — строка: код роли API (`ADMIN`,
 * `MODERATOR`, `EDITOR`) или роль команды бренда (`SHOP_OWNER`, `SHOP_FINANCE`).
 */
export const MFA_CHALLENGE_PURPOSE = 'mfa_challenge';
/** Срок одноразового токена подтверждения входа: ввести код нужно за 5 минут. */
export const MFA_CHALLENGE_TTL = '5m';

/** События журнала 2FA: включение, отключение и неудачная попытка кода. */
export const MFA_EVENT_TYPES = ['MFA_ENABLED', 'MFA_DISABLED', 'MFA_FAILED'] as const;

export type MfaEventType = (typeof MFA_EVENT_TYPES)[number];

/** Есть ли у ролей требование 2FA: пустой список `enforced` выключает требование. */
export function isMfaEnforced(
  roles: readonly string[],
  enforced: readonly string[],
): boolean {
  return roles.some((role) => enforced.includes(role));
}