import {
  ObjectStorage,
  type ObjectStat,
  type PresignPutInput,
  type PutObjectInput,
  type StoredObject,
} from '../../src/shared/kernel/storage/object-storage.js';

/**
 * S3-заменитель для тестов: e2e проверяют настоящий SQL и `sharp`, но не сеть
 * и не MinIO. Публичный адрес отличается от `MEDIA_PUBLIC_BASE_URL`, поэтому
 * тесты видят, что URL собрал адаптер, а не конфиг.
 */
export class InMemoryObjectStorage extends ObjectStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  private readonly baseUrl = 'https://media.test';

  async presignPut(key: string, input: PresignPutInput): Promise<string> {
    const query = new URLSearchParams({ contentType: input.contentType });
    return `${this.baseUrl}/upload/${key}?${query.toString()}`;
  }

  async put(key: string, input: PutObjectInput): Promise<void> {
    this.objects.set(key, { body: input.body, contentType: input.contentType });
  }

  async head(key: string): Promise<ObjectStat | null> {
    const object = this.objects.get(key);
    return object ? { sizeBytes: object.body.length } : null;
  }

  async get(key: string): Promise<StoredObject> {
    const object = this.objects.get(key);
    if (!object) {
      throw new Error(`OBJECT_NOT_FOUND: ${key}`);
    }
    return {
      body: object.body,
      contentType: object.contentType,
      sizeBytes: object.body.length,
    };
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  publicUrl(key: string): string {
    return `${this.baseUrl}/${key}`;
  }

  has(key: string): boolean {
    return this.objects.has(key);
  }

  /** Ключ из presigned URL — тестам нужно положить файл туда же. */
  static keyFromUploadUrl(uploadUrl: string): string {
    const path = new URL(uploadUrl).pathname;
    return decodeURIComponent(path.replace(/^\/upload\//, ''));
  }
}
