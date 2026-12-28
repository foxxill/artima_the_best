/**
 * Одноразовый токен подтверждения входа с 2FA (этап 3.5, `AUTH-06`): выдаётся после
 * верного пароля вместо access-токена и обменивается на сессию по коду из приложения.
 * Access-токеном быть не может — `TokenIssuer.verify` отклоняет токены с `purpose`.
 */
export abstract class MfaChallengeTokens {
  abstract issue(userId: string): Promise<string>;
  /** `userId` или `null`, если подпись, срок или назначение токена не те. */
  abstract verify(token: string): Promise<string | null>;
}