export { IdentityModule } from './identity.module.js';
export { AuthService } from './application/auth.service.js';
export { SessionService } from './application/session.service.js';
export type { AuthResult } from './application/auth-result.js';
export { isStaffRole, STAFF_ROLES } from './domain/account.entity.js';
export { isValidEmail, normalizeEmail } from './domain/email.js';
export {
  clearAuthCookie,
  clearAuthCookies,
  setAuthCookie,
  setAuthCookies,
} from './presentation/auth-cookie.js';
export type {
  Account,
  AccountStatus,
  AdminAccount,
  AdminAccountStatus,
  Role,
} from './domain/account.entity.js';
export type { AuthUser } from './domain/auth-user.js';
export type {
  AdminAccountDetailView,
  AdminAccountList,
  AdminAccountProfileView,
} from './application/admin-account.service.js';
export { AdminAccountService } from './application/admin-account.service.js';
export type {
  ListAdminAccountsQuery,
  SetAccountStatusBody,
} from './application/dto/admin-accounts.dto.js';
export type {
  AuthResponse,
  LoginResponse,
  MeResponse,
  MfaChallengeResponse,
  MfaSetupResponse,
  MfaStatusResponse,
  MfaVerifyResponse,
  RefreshResponse,
} from './presentation/auth.controller.js';
export { MfaService } from './application/mfa.service.js';
export type {
  MfaEnabledView,
  MfaSetupView,
  MfaStatusView,
} from './application/mfa.service.js';
