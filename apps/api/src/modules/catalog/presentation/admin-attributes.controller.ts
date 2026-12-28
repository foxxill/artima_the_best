import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  AdminTaxonomyService,
  type AdminAttributeOptionView,
  type AdminAttributeView,
} from '../application/admin-taxonomy.service.js';
import {
  createAttributeSchema,
  createOptionSchema,
  updateAttributeSchema,
  updateOptionSchema,
  type CreateAttributeBody,
  type CreateOptionBody,
  type UpdateAttributeBody,
  type UpdateOptionBody,
} from '../application/dto/admin-attribute.dto.js';

/**
 * Словарь характеристик из админки (этап 1.2, `ADM-29`, только `ADMIN`): определения и
 * справочник значений без деплоя. Используемое определение/опцию удалить нельзя.
 */
@Controller('admin/attributes')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN')
@RequireMfa()
export class AdminAttributesController {
  constructor(private readonly attributes: AdminTaxonomyService) {}

  @Get()
  list(@Query('categoryId') categoryId?: string): Promise<AdminAttributeView[]> {
    return this.attributes.list(categoryId);
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(createAttributeSchema)) body: CreateAttributeBody,
  ): Promise<AdminAttributeView> {
    return this.attributes.create(body);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAttributeSchema)) body: UpdateAttributeBody,
  ): Promise<AdminAttributeView> {
    return this.attributes.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string): Promise<void> {
    await this.attributes.delete(id);
  }

  @Post(':id/options')
  createOption(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createOptionSchema)) body: CreateOptionBody,
  ): Promise<AdminAttributeOptionView> {
    return this.attributes.createOption(id, body);
  }

  @Patch(':id/options/:optionId')
  updateOption(
    @Param('id') id: string,
    @Param('optionId') optionId: string,
    @Body(new ZodValidationPipe(updateOptionSchema)) body: UpdateOptionBody,
  ): Promise<AdminAttributeOptionView> {
    return this.attributes.updateOption(id, optionId, body);
  }

  @Delete(':id/options/:optionId')
  @HttpCode(204)
  async removeOption(
    @Param('id') id: string,
    @Param('optionId') optionId: string,
  ): Promise<void> {
    await this.attributes.deleteOption(id, optionId);
  }
}
