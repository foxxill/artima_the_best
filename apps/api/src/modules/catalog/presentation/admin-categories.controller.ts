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
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  AdminCategoryService,
  type AdminCategoryNode,
  type AdminCategoryView,
} from '../application/admin-category.service.js';
import {
  createCategorySchema,
  updateCategorySchema,
  type CreateCategoryBody,
  type UpdateCategoryBody,
} from '../application/dto/admin-category.dto.js';

/**
 * Категории из админки (этап 4 «Демо v2»): дерево со счётчиками товаров,
 * создание, переименование/перенос/порядок и удаление пустых. Только `ADMIN`.
 */
@Controller('admin/categories')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN')
@RequireMfa()
export class AdminCategoriesController {
  constructor(private readonly categories: AdminCategoryService) {}

  @Get()
  list(): Promise<AdminCategoryNode[]> {
    return this.categories.list();
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(createCategorySchema)) body: CreateCategoryBody,
  ): Promise<AdminCategoryView> {
    return this.categories.create(body);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCategorySchema)) body: UpdateCategoryBody,
  ): Promise<AdminCategoryView> {
    return this.categories.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string): Promise<void> {
    await this.categories.delete(id);
  }
}