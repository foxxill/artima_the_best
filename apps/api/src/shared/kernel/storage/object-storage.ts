/**
 * Порт объектного хранилища: модули не знают про S3 SDK (baseline §11.2).
 * Ключ (`key`) — путь внутри бакета; публичный адрес собирает адаптер из конфига,
 * чтобы внутренний хост хранилища не попадал в ответы API.
 */
export interface PutObjectInput {
  readonly body: Buffer;
  readonly contentType: string;
}

export interface PresignPutInput {
  readonly contentType: string;
  readonly expiresInSeconds: number;
}

export interface StoredObject {
  readonly body: Buffer;
  readonly contentType: string | null;
  readonly sizeBytes: number;
}

export interface ObjectStat {
  readonly sizeBytes: number;
}

export abstract class ObjectStorage {
  /** URL для прямой загрузки из браузера. `content-type` входит в подпись. */
  abstract presignPut(key: string, input: PresignPutInput): Promise<string>;
  abstract put(key: string, input: PutObjectInput): Promise<void>;
  /** `null` — объекта нет. Ошибки доступа — исключение, а не «нет файла». */
  abstract head(key: string): Promise<ObjectStat | null>;
  abstract get(key: string): Promise<StoredObject>;
  abstract delete(key: string): Promise<void>;
  /** Публичный адрес производной: `MEDIA_PUBLIC_BASE_URL` + ключ. */
  abstract publicUrl(key: string): string;
}
