import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  createUserCollectionSchema,
  replaceUserCollectionItemsSchema,
  updateUserCollectionSchema,
  type CreateUserCollectionBody,
  type ReplaceUserCollectionItemsBody,
  type UpdateUserCollectionBody,
} from '../application/dto/user-collection.dto.js';
import { UserCollectionService } from '../application/user-collection.service.js';
import type {
  UserCollectionSummary,
  UserCollectionView,
} from '../domain/user-collection.entity.js';

/**
 * Персональные подборки покупателя (этап 3 «Кабинеты v1»): только текущий аккаунт,
 * чужая подборка неотличима от несуществующей (`404 USER_COLLECTION_NOT_FOUND`).
 * `PUT`/`DELETE` одного товара идемпотентны и отвечают `204`.
 */
@Controller('me')
@UseGuards(AuthGuard)
export class MeCollectionsController {
  constructor(private readonly collections: UserCollectionService) {}

  @Get('collections')
  list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    /** `?product=<id>` добавляет к каждой подборке `hasProduct` (чекбоксы на карточке товара). */
    @Query('product') product?: string,
  ): Promise<UserCollectionSummary[]> {
    return this.collections.list(principal.userId, product ? product.trim() : undefined);
  }

  @Post('collections')
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createUserCollectionSchema)) body: CreateUserCollectionBody,
  ): Promise<UserCollectionSummary> {
    return this.collections.create(principal.userId, body);
  }

  @Get('collections/:id')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<UserCollectionView> {
    return this.collections.get(principal.userId, id);
  }

  @Patch('collections/:id')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserCollectionSchema)) body: UpdateUserCollectionBody,
  ): Promise<UserCollectionSummary> {
    return this.collections.update(principal.userId, id, body);
  }

  @Delete('collections/:id')
  @HttpCode(204)
  async remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<void> {
    await this.collections.remove(principal.userId, id);
  }

  @Put('collections/:id/items')
  replaceItems(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(replaceUserCollectionItemsSchema))
    body: ReplaceUserCollectionItemsBody,
  ): Promise<UserCollectionView> {
    return this.collections.replaceItems(principal.userId, id, body.productIds);
  }

  @Put('collections/:id/items/:productId')
  @HttpCode(204)
  async addItem(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Param('productId') productId: string,
  ): Promise<void> {
    await this.collections.addItem(principal.userId, id, productId);
  }

  @Delete('collections/:id/items/:productId')
  @HttpCode(204)
  async removeItem(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Param('productId') productId: string,
  ): Promise<void> {
    await this.collections.removeItem(principal.userId, id, productId);
  }
}
