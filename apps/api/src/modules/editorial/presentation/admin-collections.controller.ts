import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  collectionItemsSchema,
  createCollectionSchema,
  updateCollectionSchema,
  type CollectionItemsBody,
  type CreateCollectionBody,
  type UpdateCollectionBody,
} from '../application/dto/collection.dto.js';
import { EditorialService, type AdminCollectionView } from '../application/editorial.service.js';

/** Управление подборками: доступно `ADMIN` и `EDITOR` (модератор получает 403). */
@Controller('admin/collections')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'EDITOR')
@RequireMfa()
export class AdminCollectionsController {
  constructor(private readonly editorial: EditorialService) {}

  @Get()
  list(): Promise<AdminCollectionView[]> {
    return this.editorial.listAll();
  }

  @Post()
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createCollectionSchema)) body: CreateCollectionBody,
  ): Promise<AdminCollectionView> {
    return this.editorial.create(principal.userId, body);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCollectionSchema)) body: UpdateCollectionBody,
  ): Promise<AdminCollectionView> {
    return this.editorial.update(id, body);
  }

  @Put(':id/items')
  replaceItems(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(collectionItemsSchema)) body: CollectionItemsBody,
  ): Promise<AdminCollectionView> {
    return this.editorial.replaceItems(id, body.productIds);
  }

  @Post(':id/publish')
  publish(@Param('id') id: string): Promise<AdminCollectionView> {
    return this.editorial.publish(id);
  }

  @Post(':id/unpublish')
  unpublish(@Param('id') id: string): Promise<AdminCollectionView> {
    return this.editorial.unpublish(id);
  }
}