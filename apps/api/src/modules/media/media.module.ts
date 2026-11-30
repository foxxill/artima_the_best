import { Module } from '@nestjs/common';
import { ObjectStorage } from '../../shared/kernel/storage/object-storage.js';
import { S3ObjectStorage } from '../../shared/storage/s3-object-storage.js';
import { MediaCleanupWorker } from './application/media-cleanup.worker.js';
import { MediaService } from './application/media.service.js';
import { MediaRepository } from './domain/media.repository.js';
import { ImageProcessor } from './domain/ports/image-processor.port.js';
import { PrismaMediaRepository } from './infrastructure/prisma-media.repository.js';
import { SharpImageProcessor } from './infrastructure/sharp-image-processor.js';
import { MediaController } from './presentation/media.controller.js';

@Module({
  controllers: [MediaController],
  providers: [
    MediaService,
    MediaCleanupWorker,
    PrismaMediaRepository,
    SharpImageProcessor,
    S3ObjectStorage,
    { provide: MediaRepository, useExisting: PrismaMediaRepository },
    { provide: ImageProcessor, useExisting: SharpImageProcessor },
    { provide: ObjectStorage, useExisting: S3ObjectStorage },
  ],
  exports: [MediaService],
})
export class MediaModule {}
