/**
 * Кто выполняет запрос. Роли — строки: kernel не знает домена `identity`,
 * преобразование в `Role` делает модуль.
 */
export interface AuthenticatedPrincipal {
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly string[];
}

export type TokenVerificationFailure = 'INVALID_TOKEN' | 'ACCOUNT_BLOCKED';

export type TokenVerification =
  | { readonly ok: true; readonly principal: AuthenticatedPrincipal }
  | { readonly ok: false; readonly reason: TokenVerificationFailure };

/**
 * Порт проверки токена: реализация живёт в `identity`, guard — в kernel.
 * Так модули, которым нужен вход, не зависят от модуля аутентификации.
 */
export abstract class AccessTokenVerifier {
  abstract verify(token: string): Promise<TokenVerification>;
}