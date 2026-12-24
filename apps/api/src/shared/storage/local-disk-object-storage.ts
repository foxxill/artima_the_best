import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { DomainError } from '../kernel/errors/domain-error.js';
import {
  LocalMedia,
  type LocalMediaFile,
  type SignedUploadInput,
} from '../kernel/storage/local-media.js';
import {
  ObjectStorage,
  type ObjectStat,
  type PresignPutInput,
  type PutObjectInput,
  type StoredObject,
} from '../kernel/storage/object-storage.js';

/** Ключ — путь внутри корня: только безопасные символы, без `..` и абсолютных путей. */
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/_.-]*$/;

export interface LocalDiskStorageOptions {
  /** Каталог, где лежат файлы (создаётся при первой записи). */
  readonly rootDir: string;
  /** Абсолютный URL приёма файла: `PUT` по нему сохраняет исходник. */
  readonly uploadUrl: string;
  /** Абсолютный базовый URL раздачи производных. */
  readonly publicBaseUrl: string;
  /** Секрет подписи ссылок загрузки. */
  readonly secret: string;
  /** Лимит размера файла — тот же, что у S3-режима. */
  readonly maxBytes: number;
}

/**
 * Хранилище на локальном диске: замена S3 для разработки и демо без MinIO.
 * Порт `ObjectStorage` тот же, поэтому `media` не знает, куда пишет файлы;
 * `presignPut` возвращает ссылку на API, а раздачу производных делает `GET /api/media/files/*`.
 * Не подходит для нескольких инстансов и прода — там только S3.
 */
export class LocalDiskObjectStorage extends ObjectStorage implements LocalMedia {
  private readonly rootDir: string;

  constructor(private readonly options: LocalDiskStorageOptions) {
    super();
    this.rootDir = resolve(options.rootDir);
  }

  async presignPut(key: string, input: PresignPutInput): Promise<string> {
    const expiresAt = Math.floor((Date.now() + input.expiresInSeconds * 1000) / 1000);
    const url = new URL(this.options.uploadUrl);
    url.searchParams.set('key', key);
    url.searchParams.set('ct', input.contentType);
    url.searchParams.set('exp', String(expiresAt));
    url.searchParams.set('sig', this.sign(key, input.contentType, expiresAt));
    return url.toString();
  }

  async put(key: string, input: PutObjectInput): Promise<void> {
    await this.write(key, input.body);
  }

  async head(key: string): Promise<ObjectStat | null> {
    try {
      const info = await stat(this.pathOf(key));
      return { sizeBytes: info.size };
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  async get(key: string): Promise<StoredObject> {
    const body = await readFile(this.pathOf(key));
    return { body, contentType: contentTypeOf(key), sizeBytes: body.byteLength };
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  publicUrl(key: string): string {
    return `${this.options.publicBaseUrl}/${key}`;
  }

  async acceptUpload(input: SignedUploadInput): Promise<void> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(input.expiresAt) || input.expiresAt < nowSeconds) {
      throw uploadInvalid();
    }
    if (!this.verify(input.key, input.contentType, input.expiresAt, input.signature)) {
      throw uploadInvalid();
    }
    if (input.body.byteLength > this.options.maxBytes) {
      throw tooLarge(this.options.maxBytes);
    }
    await this.write(input.key, input.body);
  }

  async readFile(key: string): Promise<LocalMediaFile | null> {
    if (!KEY_PATTERN.test(key) || key.includes('..')) {
      return null;
    }
    try {
      const body = await readFile(this.pathOf(key));
      return { body, contentType: contentTypeOf(key) };
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  private sign(key: string, contentType: string, expiresAt: number): string {
    return createHmac('sha256', this.options.secret)
      .update(`${key}\n${contentType}\n${expiresAt}`)
      .digest('hex');
  }

  private verify(
    key: string,
    contentType: string,
    expiresAt: number,
    signature: string,
  ): boolean {
    const expected = Buffer.from(this.sign(key, contentType, expiresAt), 'utf8');
    const actual = Buffer.from(signature, 'utf8');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  private async write(key: string, body: Buffer): Promise<void> {
    const target = this.pathOf(key);
    await mkdir(dirname(target), { recursive: true });
    const temporary = `${target}.tmp-${randomUUID()}`;
    await writeFile(temporary, body);
    await rename(temporary, target);
  }

  private pathOf(key: string): string {
    if (!KEY_PATTERN.test(key)) {
      throw new DomainError('MEDIA_NOT_FOUND', 'Файл не найден');
    }
    const segments = key.split('/').filter((segment) => segment.length > 0 && segment !== '..');
    const target = resolve(this.rootDir, ...segments);
    if (!target.startsWith(this.rootDir + sep)) {
      throw new DomainError('MEDIA_NOT_FOUND', 'Файл не найден');
    }
    return target;
  }
}

function contentTypeOf(key: string): string | null {
  return key.endsWith('.webp') ? 'image/webp' : null;
}

function uploadInvalid(): DomainError {
  return new DomainError(
    'MEDIA_UPLOAD_INVALID',
    'Ссылка загрузки недействительна или истекла',
    undefined,
    403,
  );
}

function tooLarge(maxBytes: number): DomainError {
  return new DomainError(
    'MEDIA_TOO_LARGE',
    `Файл больше ${Math.floor(maxBytes / 1024 / 1024)} МБ`,
    { maxBytes },
    413,
  );
}

function isNotFound(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'ENOENT';
}
