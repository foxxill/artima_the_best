import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { AuthService } from '../application/auth.service.js';
import { setStaffRolesSchema, type SetStaffRolesBody } from '../application/dto/staff.dto.js';
import { isStaffRole, type Account, type StaffRole } from '../domain/account.entity.js';

export interface StaffMemberResponse {
  readonly userId: string;
  readonly email: string;
  /** Только staff-роли: `BUYER`/`SELLER` в админке не показываются. */
  readonly roles: readonly StaffRole[];
}

/** Управление командой: доступно только `ADMIN`. */
@Controller('admin/staff')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN')
@RequireMfa()
export class AdminStaffController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  async list(): Promise<StaffMemberResponse[]> {
    const accounts = await this.auth.listStaff();
    return accounts.map(toStaffMember);
  }

  @Put()
  async setRoles(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(setStaffRolesSchema)) body: SetStaffRolesBody,
  ): Promise<StaffMemberResponse> {
    const account = await this.auth.setStaffRoles(principal.userId, body.email, body.roles);
    return toStaffMember(account);
  }
}

function toStaffMember(account: Account): StaffMemberResponse {
  return {
    userId: account.id,
    email: account.email,
    roles: account.roles.filter(isStaffRole),
  };
}
