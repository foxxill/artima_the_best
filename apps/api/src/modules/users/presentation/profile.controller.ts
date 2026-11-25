import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { UsersService } from '../application/users.service.js';
import {
  updateProfileSchema,
  type UpdateProfileBody,
} from '../application/dto/update-profile.dto.js';
import type { Profile } from '../domain/profile.entity.js';

@Controller('profile')
export class ProfileController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @UseGuards(AuthGuard)
  get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<Profile> {
    return this.users.getProfile(principal.userId);
  }

  @Patch()
  @UseGuards(AuthGuard)
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileBody,
  ): Promise<Profile> {
    return this.users.updateProfile(principal.userId, body);
  }
}
