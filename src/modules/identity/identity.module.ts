import { Global, Module } from '@nestjs/common';
import { AccessTokenVerifier } from '../../shared/kernel/web/auth/principal.js';
import { UsersModule } from '../users/index.js';
import { AuthService } from './application/auth.service.js';
import { DevLoginUseCase } from './application/dev-login.use-case.js';
import { AccountRepository } from './domain/account.repository.js';
import { TokenIssuer } from './domain/ports/token-issuer.js';
import { IdentityAccessTokenVerifier } from './infrastructure/identity-access-token-verifier.js';
import { JoseTokenIssuer } from './infrastructure/jose-token-issuer.js';
import { PrismaAccountRepository } from './infrastructure/prisma-account.repository.js';
import { AuthController } from './presentation/auth.controller.js';

/**
 * Глобальный модуль: `AccessTokenVerifier` нужен kernel-гардам в любом модуле,
 * а явный импорт `identity` из `users` дал бы цикл — `identity` сам создаёт профиль через `users`.
 */
@Global()
@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    DevLoginUseCase,
    PrismaAccountRepository,
    { provide: AccountRepository, useExisting: PrismaAccountRepository },
    JoseTokenIssuer,
    { provide: TokenIssuer, useExisting: JoseTokenIssuer },
    { provide: AccessTokenVerifier, useClass: IdentityAccessTokenVerifier },
  ],
  exports: [AuthService, AccessTokenVerifier],
})
export class IdentityModule {}
