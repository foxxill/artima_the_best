import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../kernel/config/index.js';
import { DomainError } from '../kernel/errors/domain-error.js';
import {
  ObjectStorage,
  type ObjectStat,
  type PresignPutInput,
  type PutObjectInput,
  type StoredObject,
} from '../kernel/storage/object-storage.js';

/**
 * S3-совместимое хранилище: MinIO в разработке, объектное хранилище в проде
 * (baseline §4.1). Клиент создаётся лениво, поэтому API стартует без поднятого MinIO,
 * а медиа-эндпоинты отвечают `503 MEDIA_UNAVAILABLE`.
 */
@Injectable()
export class S3ObjectStorage extends ObjectStorage {
  private client: S3Client | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  async presignPut(key: string, input: PresignPutInput): Promise<string> {
    const { client, bucket } = this.requireClient();

    return getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: input.contentType,
      }),
      { expiresIn: input.expiresInSeconds },
    );
  }

  async put(key: string, input: PutObjectInput): Promise<void> {
    const { client, bucket } = this.requireClient();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    );
  }

  async head(key: string): Promise<ObjectStat | null> {
    const { client, bucket } = this.requireClient();
    try {
      const response = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return { sizeBytes: response.ContentLength ?? 0 };
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  async get(key: string): Promise<StoredObject> {
    const { client, bucket } = this.requireClient();
    const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const body = await response.Body?.transformToByteArray();
    if (!body) {
      throw new DomainError('MEDIA_UNAVAILABLE', 'Хранилище вернуло пустой объект', undefined, 503);
    }

    return {
      body: Buffer.from(body),
      contentType: response.ContentType ?? null,
      sizeBytes: body.byteLength,
    };
  }

  async delete(key: string): Promise<void> {
    const { client, bucket } = this.requireClient();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  publicUrl(key: string): string {
    const base = this.config.MEDIA_PUBLIC_BASE_URL;
    if (!base) {
      throw unavailable();
    }
    return `${base.replace(/\/+$/, '')}/${key}`;
  }

  private requireClient(): { client: S3Client; bucket: string } {
    const { S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = this.config;
    if (!this.config.isMediaConfigured || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
      throw unavailable();
    }

    this.client ??= new S3Client({
      region: this.config.S3_REGION,
      ...(this.config.S3_ENDPOINT ? { endpoint: this.config.S3_ENDPOINT } : {}),
      forcePathStyle: this.config.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: S3_ACCESS_KEY_ID,
        secretAccessKey: S3_SECRET_ACCESS_KEY,
      },
    });

    return { client: this.client, bucket: S3_BUCKET };
  }
}

function unavailable(): DomainError {
  return new DomainError(
    'MEDIA_UNAVAILABLE',
    'Загрузка файлов не настроена: нет S3-хранилища',
    undefined,
    503,
  );
}

function isNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const name = (error as { name?: unknown }).name;
  const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  return name === 'NotFound' || name === 'NoSuchKey' || status === 404;
}
