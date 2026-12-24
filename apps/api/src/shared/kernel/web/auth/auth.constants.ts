/** Имя cookie с access-токеном. Одно место, где оно зафиксировано. */
export const ACCESS_TOKEN_COOKIE = 'access_token';

/** Cookie с refresh-токеном: httpOnly, живёт только на путях `/api/auth/*`. */
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

/** Cookie и заголовок CSRF (double-submit): значение cookie читает JS и шлёт в заголовке. */
export const CSRF_TOKEN_COOKIE = 'csrf_token';
export const CSRF_TOKEN_HEADER = 'x-csrf-token';
