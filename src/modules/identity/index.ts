export { IdentityModule } from './identity.module.js';
export { AuthService } from './application/auth.service.js';
export { clearAuthCookie, setAuthCookie } from './presentation/auth-cookie.js';
export type { Account, AccountStatus, Role } from './domain/account.entity.js';
export type { AuthUser } from './domain/auth-user.js';
export type { DevLoginResponse, MeResponse } from './presentation/auth.controller.js';
