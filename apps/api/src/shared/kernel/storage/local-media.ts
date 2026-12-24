/**
 * Локальный режим медиа (без S3): браузер грузит файл в API по подписанной ссылке,
 * а производные раздаёт сам API. Порт отделён от `ObjectStorage`, чтобы модуль `media`
 * не знал, какой адаптер выбран; в режиме S3 оба метода отвечают `404`.
 */
export interface SignedUploadInput {
  readonly key: string;
  readonly contentType: string;
  readonly expiresAt: number;
  readonly signature: string;
  readonly body: Buffer;
}

export interface LocalMediaFile {
  readonly body: Buffer;
  /** `null` — тип не определяется по ключу (локальный режим хранит только webp). */
  readonly contentType: string | null;
}

export abstract class LocalMedia {
  /** Проверить подпись, срок и размер, затем сохранить исходник под `key`. */
  abstract acceptUpload(input: SignedUploadInput): Promise<void>;
  /** `null` — файла нет или ключ недопустим. */
  abstract readFile(key: string): Promise<LocalMediaFile | null>;
}
