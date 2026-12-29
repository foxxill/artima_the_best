import { Body, Controller, Get, Param, Put, Query, UseGuards } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { Roles } from '../../../shared/kernel/web/auth/roles.decorator.js';
import { RolesGuard } from '../../../shared/kernel/web/auth/roles.guard.js';
import { MfaGuard, RequireMfa } from '../../../shared/kernel/web/auth/mfa.guard.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import {
  storefrontSlotsSchema,
  type StorefrontSlotsBody,
} from '../application/dto/storefront.dto.js';
import { StorefrontService, type AdminStorefrontView } from '../application/storefront.service.js';
import type { StorefrontPlace, StorefrontSlotInput } from '../domain/storefront.entity.js';

/**
 * Конструктор витрины (`ADM-27`, этап 4.6): слоты главной и категорий. Доступно
 * `ADMIN` и `EDITOR` (модератор получает `403 ROLE_REQUIRED`); слоты «продвижение»
 * не создаются (`D-14`).
 */
@Controller('admin/storefronts')
@UseGuards(AuthGuard, RolesGuard, MfaGuard)
@Roles('ADMIN', 'EDITOR')
@RequireMfa()
export class AdminStorefrontsController {
  constructor(private readonly storefronts: StorefrontService) {}

  /** `:place` — `home` или `category`; для категории нужен `?category=<slug>`. */
  @Get(':place')
  get(
    @Param('place') place: string,
    @Query('category') category?: string,
  ): Promise<AdminStorefrontView> {
    return this.storefronts.getAdmin(parsePlace(place), category ?? null);
  }

  /** Полная замена слотов места: порядок массива = порядок блоков на витрине. */
  @Put(':place')
  replace(
    @Param('place') place: string,
    @Query('category') category: string | undefined,
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(storefrontSlotsSchema)) body: StorefrontSlotsBody,
  ): Promise<AdminStorefrontView> {
    const inputs: StorefrontSlotInput[] = body.slots.map((slot) => ({
      source: slot.source,
      targetType: slot.targetType,
      targetId: slot.targetId,
      title: slot.title ?? null,
      startsAt: slot.startsAt ?? null,
      endsAt: slot.endsAt ?? null,
    }));
    return this.storefronts.replace(parsePlace(place), category ?? null, inputs, principal.userId);
  }
}

function parsePlace(value: string): StorefrontPlace {
  if (value === 'home') {
    return 'HOME';
  }
  if (value === 'category') {
    return 'CATEGORY';
  }
  throw DomainError.notFound('STOREFRONT_PLACE_NOT_FOUND', 'Место витрины не найдено');
}
