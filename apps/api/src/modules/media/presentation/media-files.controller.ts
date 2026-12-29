import { Controller, Get, HttpCode, Inject, Param, Put, Query, Req, Res } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { LocalMedia } from '../../../shared/kernel/storage/local-media.js';
import { PUBLIC_KEY_PREFIX } from '../domain/storage-key.js';

/** Минимум от Express Response, нужный раздаче файла. */
interface FileResponse {
  setHeader(name: string, value: string): unknown;
  status(code: number): { send(body: Buffer): void };
}

/**
 * Маршруты локального режима медиа (без S3): браузер грузит файл по подписанной ссылке
 * прямо в API и получает производные с того же API. В режиме S3 `LocalMedia` — заглушка:
 * загрузка отвечает `403 MEDIA_UPLOAD_INVALID`, раздача — `404 MEDIA_NOT_FOUND`.
 */
@Controller('media')
export class MediaFilesController {
  constructor(
    private readonly local: LocalMedia,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Тело — сырые байты: `content-type` входит в подпись, лимит как у S3-режима. */
  @Put('local-upload')
  @HttpCode(204)
  async upload(
    @Req() request: IncomingMessage,
    @Query('key') key = '',
    @Query('ct') contentType = '',
    @Query('exp') expires = '',
    @Query('sig') signature = '',
  ): Promise<void> {
    const expiresAt = Number.parseInt(expires, 10);
    if (!Number.isInteger(expiresAt) || headerContentType(request) !== contentType) {
      throw uploadInvalid();
    }

    const body = await readBody(request, this.config.MEDIA_MAX_BYTES);
    await this.local.acceptUpload({ key, contentType, expiresAt, signature, body });
  }

  /**
   * Публичная раздача производных: ключ — путь внутри хранилища (`media/public/...`).
   * Приватные ключи (`media/private/*` — референсы визуального поиска, этап 5.2)
   * не отдаются: снаружи они неотличимы от несуществующих.
   */
  @Get('files/*path')
  async file(
    @Param('path') path: string | string[],
    @Res() response: FileResponse,
  ): Promise<void> {
    const key = Array.isArray(path) ? path.join('/') : path;
    const file = key.startsWith(`${PUBLIC_KEY_PREFIX}/`) ? await this.local.readFile(key) : null;
    if (!file) {
      throw DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден');
    }

    response.setHeader('content-type', file.contentType ?? 'application/octet-stream');
    response.setHeader('cache-control', 'public, max-age=31536000, immutable');
    response.setHeader('x-content-type-options', 'nosniff');
    response.status(200).send(file.body);
  }
}

/**
 * Читает сырое тело с лимитом. После превышения поток дочитывается «в никуда»:
 * иначе браузер получил бы обрыв соединения вместо честного `413`.
 */
function readBody(request: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;

    request.on('data', (chunk: Buffer) => {
      if (settled) {
        return;
      }
      size += chunk.byteLength;
      if (size > maxBytes) {
        settled = true;
        chunks.length = 0;
        reject(tooLarge(maxBytes));
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks));
      }
    });
    request.on('error', (error: Error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function headerContentType(request: IncomingMessage): string {
  const raw = request.headers['content-type'];
  return (Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '')).split(';')[0]?.trim() ?? '';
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
