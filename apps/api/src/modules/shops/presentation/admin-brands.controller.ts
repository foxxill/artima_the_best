import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { Brand360Service, type Brand360View } from '../application/brand-360.service.js';
import { brandNoteSchema, type BrandNoteBody } from '../application/dto/application-review.dto.js';
import type { BrandNote } from '../domain/brand-note.entity.js';

/**
 * Brand 360 (этап 3.2, `ADM-05`): профиль, заявка, онбординг, товары, заказы,
 * решения и внутренние заметки staff. Доступна `ADMIN` и `MODERATOR`.
 */
@Controller('admin/brands')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'MODERATOR')
@RequireMfa()
export class AdminBrandsController {
  constructor(private readonly brands: Brand360Service) {}

  @Get(':id')
  get(@Param('id') id: string): Promise<Brand360View> {
    return this.brands.get(id);
  }

  /** Внутренняя заметка staff: бренду не показывается. */
  @Post(':id/notes')
  addNote(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(brandNoteSchema)) body: BrandNoteBody,
  ): Promise<BrandNote> {
    return this.brands.addNote(principal.userId, id, body.body);
  }
}
