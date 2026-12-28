import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  AdminAccountService,
  type AdminAccountDetailView,
  type AdminAccountList,
} from '../application/admin-account.service.js';
import {
  listAdminAccountsQuerySchema,
  setAccountStatusSchema,
  type ListAdminAccountsQuery,
  type SetAccountStatusBody,
} from '../application/dto/admin-accounts.dto.js';
import type { AdminAccount } from '../domain/account.entity.js';

/**
 * Аккаунты в админке (этап 5 «Демо v2»): просмотр — `ADMIN`/`MODERATOR`,
 * блокировка и разблокировка — только `ADMIN`. Email и профиль — PII:
 * в логи попадают только идентификаторы и статусы.
 */
@Controller('admin/accounts')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'MODERATOR')
@RequireMfa()
export class AdminAccountsController {
  constructor(private readonly accounts: AdminAccountService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(listAdminAccountsQuerySchema))
    query: ListAdminAccountsQuery,
  ): Promise<AdminAccountList> {
    return this.accounts.list(query);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<AdminAccountDetailView> {
    return this.accounts.get(id);
  }

  @Patch(':id/status')
  @Roles('ADMIN')
  setStatus(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setAccountStatusSchema)) body: SetAccountStatusBody,
  ): Promise<AdminAccount> {
    return this.accounts.setStatus(principal.userId, id, body);
  }
}