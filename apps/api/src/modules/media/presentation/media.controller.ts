import { Body, Controller, Delete, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../shared/kernel/web/auth/auth.guard.js';
import { CurrentPrincipal } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { MediaService } from '../application/media.service.js';
import {
  uploadIntentSchema,
  type UploadIntentBody,
} from '../application/dto/upload-intent.dto.js';
import type { CompletedMedia, UploadIntent } from '../domain/media.entity.js';

/**
 * Загрузка файлов. Роль не требуется: `media` не знает, для чего файл
 * (baseline §11.2), ограничения по использованию проверяет потребитель.
 */
@Controller('media')
@UseGuards(AuthGuard)
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('uploads')
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(uploadIntentSchema)) body: UploadIntentBody,
  ): Promise<UploadIntent> {
    return this.media.createUploadIntent(principal.userId, body);
  }

  @Post(':id/complete')
  complete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<CompletedMedia> {
    return this.media.completeUpload(principal.userId, id);
  }

  /** Файл, привязанный к товару, удалить нельзя: сначала уберите его из галереи. */
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ): Promise<void> {
    await this.media.delete(principal.userId, id);
  }
}
