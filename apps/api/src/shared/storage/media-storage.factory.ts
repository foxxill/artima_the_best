import type { AppConfig } from '../kernel/config/index.js';
import { DomainError } from '../kernel/errors/domain-error.js';
import { LocalMedia } from '../kernel/storage/local-media.js';
import { ObjectStorage } from '../kernel/storage/object-storage.js';
import { LocalDiskObjectStorage } from './local-disk-object-storage.js';
import { S3ObjectStorage } from './s3-object-storage.js';

/**
 * Выбор адаптера хранилища по конфигу: `s3`, `local` или «медиа выключено».
 * В выключенном режиме остаётся S3-адаптер — он ленивый и отвечает `503 MEDIA_UNAVAILABLE`.
 */
export function createObjectStorage(config: AppConfig): ObjectStorage {
  return config.mediaStorage === 'local' ? createLocalDiskStorage(config) : new S3ObjectStorage(config);
}

/** Локальная загрузка и раздача есть только в режиме `local`; иначе маршруты отвечают `404`. */
export function createLocalMedia(config: AppConfig): LocalMedia {
  return config.mediaStorage === 'local' ? createLocalDiskStorage(config) : UNCONFIGURED_LOCAL_MEDIA;
}

function createLocalDiskStorage(config: AppConfig): LocalDiskObjectStorage {
  const base = (config.APP_PUBLIC_URL ?? '').replace(/\/+$/, '');
  const mediaBase = `${base}/${config.API_PREFIX}/media`;
  return new LocalDiskObjectStorage({
    rootDir: config.MEDIA_LOCAL_DIR,
    uploadUrl: `${mediaBase}/local-upload`,
    publicBaseUrl: `${mediaBase}/files`,
    secret: config.MEDIA_LOCAL_SECRET ?? config.JWT_ACCESS_SECRET,
    maxBytes: config.MEDIA_MAX_BYTES,
  });
}

const UNCONFIGURED_LOCAL_MEDIA: LocalMedia = {
  acceptUpload: () => Promise.reject(DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден')),
  readFile: () => Promise.resolve(null),
};
