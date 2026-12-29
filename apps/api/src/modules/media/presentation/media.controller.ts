import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CurrentPrincipalOptional } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import { OptionalAuthGuard } from '../../../shared/kernel/web/auth/optional-auth.guard.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import {
  ensureGuestSessionId,
  guestOwnerId,
  readGuestSessionId,
} from '../../../shared/kernel/web/guest-session.js';
import type { HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { MediaService } from '../application/media.service.js';
import {
  uploadIntentSchema,
  type UploadIntentBody,
} from '../application/dto/upload-intent.dto.js';
import type {
  CompletedMedia,
  CompletedReferenceMedia,
  MediaPurpose,
  UploadIntent,
} from '../domain/media.entity.js';

interface GuestRequest {
  cookies?: Record<string, string | undefined>;
}

/**
 * Загрузка файлов. Роль не требуется: `media` не знает, для чего файл
 * (baseline §11.2), ограничения по использованию проверяет потребитель.
 * С этапа 5.2 гость может загрузить приватный референс визуального поиска
 * (`purpose: SEARCH_REFERENCE`): владельцем становится гостевая сессия.
 */
@Controller('media')
@UseGuards(OptionalAuthGuard)
export class MediaController {
  constructor(
    private readonly media: MediaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('uploads')
  create(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: GuestRequest,
    @Res({ passthrough: true }) response: HttpResponseLike,
    @Body(new ZodValidationPipe(uploadIntentSchema)) body: UploadIntentBody,
  ): Promise<UploadIntent> {
    const owner = this.ownerForUpload(principal, request, response, body.purpose);
    return this.media.createUploadIntent(owner, body);
  }

  @Post(':id/complete')
  complete(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: GuestRequest,
    @Param('id') id: string,
  ): Promise<CompletedMedia | CompletedReferenceMedia> {
    return this.media.completeUpload(this.ownerOf(principal, request), id);
  }

  /** Файл, привязанный к товару, удалить нельзя: сначала уберите его из галереи. */
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
    @Req() request: GuestRequest,
    @Param('id') id: string,
  ): Promise<void> {
    await this.media.delete(this.ownerOf(principal, request), id);
  }

  /** Фото товара — только со входом; приватный референс — и гостю (новая сессия). */
  private ownerForUpload(
    principal: AuthenticatedPrincipal | undefined,
    request: GuestRequest,
    response: HttpResponseLike,
    purpose: MediaPurpose,
  ): string {
    if (principal) {
      return principal.userId;
    }
    if (purpose !== 'SEARCH_REFERENCE') {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }
    return guestOwnerId(ensureGuestSessionId(request, response, this.config));
  }

  private ownerOf(
    principal: AuthenticatedPrincipal | undefined,
    request: GuestRequest,
  ): string {
    if (principal) {
      return principal.userId;
    }
    const sessionId = readGuestSessionId(request);
    if (!sessionId) {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }
    return guestOwnerId(sessionId);
  }
}
