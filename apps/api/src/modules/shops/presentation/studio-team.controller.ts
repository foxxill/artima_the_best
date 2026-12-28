import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import {
  ShopPermission,
  ShopPermissionGuard,
} from '../../../shared/kernel/web/auth/shop-permission.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  inviteMemberSchema,
  updateMemberRoleSchema,
  type InviteMemberBody,
  type UpdateMemberRoleBody,
} from '../application/dto/team.dto.js';
import { TeamService, type TeamView } from '../application/team.service.js';

/**
 * Команда бренда (этап 3.4, `STU-29`): участники, роли и приглашения. Доступно
 * владельцу и администратору бренда — строка `Команда` матрицы PRODUCT_MAP §4.10.
 */
@Controller('studio/team')
@UseGuards(AuthGuard, RolesGuard, ShopPermissionGuard)
@Roles('SELLER')
@ShopPermission('TEAM', 'FULL')
export class StudioTeamController {
  constructor(private readonly team: TeamService) {}

  /** Владелец, участники и приглашения (включая просроченные). */
  @Get()
  list(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<TeamView> {
    return this.team.getTeam(principal.userId);
  }

  /** Приглашение по email: повторное обновляет срок и роль ожидающего приглашения. */
  @Post()
  invite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(inviteMemberSchema)) body: InviteMemberBody,
  ): Promise<TeamView> {
    return this.team.invite(principal.userId, body);
  }

  /** Смена роли участника: владельца изменить нельзя (`409 CANNOT_REMOVE_OWNER`). */
  @Patch(':accountId')
  updateRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('accountId') accountId: string,
    @Body(new ZodValidationPipe(updateMemberRoleSchema)) body: UpdateMemberRoleBody,
  ): Promise<TeamView> {
    return this.team.updateMemberRole(principal.userId, accountId, body.role);
  }

  /** Удаление участника: доступ пропадает сразу, владелец не удаляется. */
  @Delete(':accountId')
  remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('accountId') accountId: string,
  ): Promise<TeamView> {
    return this.team.removeMember(principal.userId, accountId);
  }

  /** Отзыв ожидающего приглашения: ссылка из письма перестаёт работать. */
  @Delete('invitations/:invitationId')
  @HttpCode(200)
  cancelInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId') invitationId: string,
  ): Promise<TeamView> {
    return this.team.cancelInvitation(principal.userId, invitationId);
  }
}
