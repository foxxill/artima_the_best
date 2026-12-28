import { Global, Module } from '@nestjs/common';
import { AccessTokenVerifier } from '../../shared/kernel/web/auth/principal.js';
import { UsersModule } from '../users/index.js';
import { AdminAccountService } from './application/admin-account.service.js';
import { AuthService } from './application/auth.service.js';
import { LoginUseCase } from './application/login.use-case.js';
import { MfaChallengeUseCase } from './application/mfa-challenge.use-case.js';
import { MfaCodeVerifier } from './application/mfa-code-verifier.js';
import { MfaService } from './application/mfa.service.js';
import { RegisterUseCase } from './application/register.use-case.js';
import { SessionService } from './application/session.service.js';
import { AccountRepository } from './domain/account.repository.js';
import { MfaChallengeTokens } from './domain/ports/mfa-challenge-tokens.js';
import { MfaSecretCipher } from './domain/ports/mfa-secret-cipher.js';
import { PasswordHasher } from './domain/ports/password-hasher.js';
import { TokenIssuer } from './domain/ports/token-issuer.js';
import { SessionRepository } from './domain/session.repository.js';
import { AesGcmMfaSecretCipher } from './infrastructure/aes-gcm-mfa-secret-cipher.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import { IdentityAccessTokenVerifier } from './infrastructure/identity-access-token-verifier.js';
import { JoseMfaChallengeTokens } from './infrastructure/jose-mfa-challenge-tokens.js';
import { JoseTokenIssuer } from './infrastructure/jose-token-issuer.js';
import { PrismaAccountRepository } from './infrastructure/prisma-account.repository.js';
import { PrismaSessionRepository } from './infrastructure/prisma-session.repository.js';
import { AdminAccountsController } from './presentation/admin-accounts.controller.js';
import { AdminStaffController } from './presentation/admin-staff.controller.js';
import { AuthController } from './presentation/auth.controller.js';

/**
 * Глобальный модуль: `AccessTokenVerifier` нужен kernel-гардам в любом модуле,
 * а явный импорт `identity` из `users` дал бы цикл — `identity` сам создаёт профиль через `users`.
 */
@Global()
@Module({
  imports: [UsersModule],
  controllers: [AuthController, AdminStaffController, AdminAccountsController],
  providers: [
    AuthService,
    AdminAccountService,
    SessionService,
    LoginUseCase,
    MfaService,
    MfaChallengeUseCase,
    MfaCodeVerifier,
    RegisterUseCase,
    PrismaAccountRepository,
    PrismaSessionRepository,
    { provide: AccountRepository, useExisting: PrismaAccountRepository },
    { provide: SessionRepository, useExisting: PrismaSessionRepository },
    Argon2PasswordHasher,
    { provide: PasswordHasher, useExisting: Argon2PasswordHasher },
    JoseTokenIssuer,
    { provide: TokenIssuer, useExisting: JoseTokenIssuer },
    { provide: AccessTokenVerifier, useClass: IdentityAccessTokenVerifier },
    AesGcmMfaSecretCipher,
    { provide: MfaSecretCipher, useExisting: AesGcmMfaSecretCipher },
    JoseMfaChallengeTokens,
    { provide: MfaChallengeTokens, useExisting: JoseMfaChallengeTokens },
  ],
  exports: [AuthService, SessionService, AccessTokenVerifier, MfaService],
})
export class IdentityModule {}
