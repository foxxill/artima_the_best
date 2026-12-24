import { Module } from '@nestjs/common';
import { APP_CONFIG } from '../../shared/kernel/config/index.js';
import { LocalMedia } from '../../shared/kernel/storage/local-media.js';
import { ObjectStorage } from '../../shared/kernel/storage/object-storage.js';
import {
  createLocalMedia,
  createObjectStorage,
} from '../../shared/storage/media-storage.factory.js';
import { MediaCleanupWorker } from './application/media-cleanup.worker.js';
import { MediaService } from './application/media.service.js';
import { MediaRepository } from './domain/media.repository.js';
import { ImageProcessor } from './domain/ports/image-processor.port.js';
import { PrismaMediaRepository } from './infrastructure/prisma-media.repository.js';
import { SharpImageProcessor } from './infrastructure/sharp-image-processor.js';
import { MediaController } from './presentation/media.controller.js';
import { MediaFilesController } from './presentation/media-files.controller.js';

@Module({
  controllers: [MediaController, MediaFilesController],
  providers: [
    MediaService,
    MediaCleanupWorker,
    PrismaMediaRepository,
    SharpImageProcessor,
    { provide: MediaRepository, useExisting: PrismaMediaRepository },
    { provide: ImageProcessor, useExisting: SharpImageProcessor },
    { provide: ObjectStorage, inject: [APP_CONFIG], useFactory: createObjectStorage },
    { provide: LocalMedia, inject: [APP_CONFIG], useFactory: createLocalMedia },
  ],
  exports: [MediaService],
})
export class MediaModule {}
