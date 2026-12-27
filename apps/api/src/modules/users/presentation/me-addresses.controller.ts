import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { AddressService } from '../application/address.service.js';
import {
  createAddressSchema,
  updateAddressSchema,
  type CreateAddressBody,
  type UpdateAddressBody,
} from '../application/dto/address.dto.js';
import type { Address } from '../domain/address.entity.js';

/**
 * Адресная книга покупателя (этап 2 «Кабинеты v1»): только текущий аккаунт.
 * Чужой или несуществующий адрес неотличимы — `404 ADDRESS_NOT_FOUND`.
 */
@Controller('me')
@UseGuards(AuthGuard)
export class MeAddressesController {
  constructor(private readonly addresses: AddressService) {}

  @Get('addresses')
  list(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<Address[]> {
    return this.addresses.list(principal.userId);
  }

  @Post('addresses')
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createAddressSchema)) body: CreateAddressBody,
  ): Promise<Address> {
    return this.addresses.create(principal.userId, body);
  }

  @Patch('addresses/:id')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAddressSchema)) body: UpdateAddressBody,
  ): Promise<Address> {
    return this.addresses.update(principal.userId, id, body);
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  async remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<void> {
    await this.addresses.remove(principal.userId, id);
  }
}
