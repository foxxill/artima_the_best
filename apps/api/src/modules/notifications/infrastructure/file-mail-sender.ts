import { Inject, Injectable } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import {
  MailSender,
  type MailDelivery,
  type MailMessage,
} from '../domain/ports/mail-sender.port.js';

/** Провайдер в журнале отправки: по нему видно, что письмо ушло в файл, а не получателю. */
export const FILE_MAIL_PROVIDER = 'file';

/**
 * Реализация `MailSender` до выбора провайдера (`ST-01`, `D-09`): пишет письмо в
 * `.mail/*.eml` (RFC 822), как это делают отладочные SMTP-серверы. Файл можно открыть
 * почтовым клиентом; в dev и e2e каталог проверяется тестом.
 *
 * Заголовки с кириллицей кодируются по RFC 2047 (base64), тело — UTF-8.
 */
@Injectable()
export class FileMailSender extends MailSender {
  readonly provider = FILE_MAIL_PROVIDER;
  private readonly outboxDir: string;
  private readonly from: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super();
    this.outboxDir = resolve(config.MAIL_OUTBOX_DIR);
    this.from = config.MAIL_FROM;
  }

  async send(message: MailMessage): Promise<MailDelivery> {
    await mkdir(this.outboxDir, { recursive: true });

    const messageId = randomUUID();
    const fileName = `${Date.now()}-${messageId.slice(0, 8)}-${safeName(message.to)}.eml`;
    await writeFile(join(this.outboxDir, fileName), buildEml(message, this.from, messageId), 'utf8');
    return { provider: this.provider, messageId: fileName };
  }
}

/** Письмо целиком: заголовки, пустая строка, тело; строки — CRLF по RFC 5322. */
function buildEml(message: MailMessage, from: string, messageId: string): string {
  const headers = [
    `From: ${from}`,
    `To: ${message.to}`,
    `Subject: ${encodeHeader(message.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${messageId}@artima.local>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${message.text.replace(/\r?\n/g, '\r\n')}\r\n`;
}

/** RFC 2047: не-ASCII заголовок — base64-слово, иначе почтовые клиенты ломают кириллицу. */
function encodeHeader(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) {
    return value;
  }
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

/** Имя файла: e-mail превращается в безопасный суффикс, без `@`, `..` и разделителей. */
function safeName(email: string): string {
  const base = email.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
  return (base.length > 0 ? base : 'recipient').slice(0, 60);
}
