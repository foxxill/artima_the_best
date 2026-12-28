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
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  createSelectionSchema,
  updateSelectionSchema,
  type CreateSelectionBody,
  type UpdateSelectionBody,
} from '../application/dto/selection.dto.js';
import {
  SelectionService,
  type AdminSelectionView,
} from '../application/selection.service.js';

/**
 * Метки «Выбор редакции» (`CAT-08`, `ADM-26`, §7.3): доступно `ADMIN` и `EDITOR`
 * (модератор получает `403 ROLE_REQUIRED`). Метка не продаётся — платного источника нет.
 */
@Controller('admin/selections')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'EDITOR')
@RequireMfa()
export class AdminSelectionsController {
  constructor(private readonly selections: SelectionService) {}

  @Get()
  list(): Promise<AdminSelectionView[]> {
    return this.selections.listAll();
  }

  @Post()
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createSelectionSchema)) body: CreateSelectionBody,
  ): Promise<AdminSelectionView> {
    return this.selections.create(principal.userId, body);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSelectionSchema)) body: UpdateSelectionBody,
  ): Promise<AdminSelectionView> {
    return this.selections.update(id, body);
  }

  /** Снятие метки: запись остаётся в истории со статусом `REVOKED`. */
  @Delete(':id')
  @HttpCode(200)
  revoke(@Param('id') id: string): Promise<AdminSelectionView> {
    return this.selections.revoke(id);
  }
}
