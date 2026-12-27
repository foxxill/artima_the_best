import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import { FileMailSender } from './file-mail-sender.js';

let dir: string;

function build(): FileMailSender {
  const config = { MAIL_FROM: 'no-reply@artima.test', MAIL_OUTBOX_DIR: dir } as unknown as AppConfig;
  return new FileMailSender(config);
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'artima-mail-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('FileMailSender', () => {
  it('пишет письмо в .eml с заголовками и телом', async () => {
    const sender = build();

    const delivery = await sender.send({
      to: 'anna@example.com',
      subject: 'Добро пожаловать в ARTIMA',
      text: 'Здравствуйте, Анна!\n\nhttps://artima.example/account',
    });

    expect(delivery.provider).toBe('file');
    expect(delivery.messageId.endsWith('.eml')).toBe(true);

    const files = await readdir(dir);
    expect(files).toEqual([delivery.messageId]);

    const eml = await readFile(join(dir, delivery.messageId), 'utf8');
    expect(eml).toContain('From: no-reply@artima.test');
    expect(eml).toContain('To: anna@example.com');
    expect(eml).toContain('Content-Type: text/plain; charset=utf-8');
    // Кириллица в теме кодируется RFC 2047, чтобы почтовые клиенты её не ломали.
    expect(eml).toContain('Subject: =?UTF-8?B?');
    expect(eml).toContain('https://artima.example/account');
    expect(eml).toContain('\r\n\r\n');
  });

  it('создаёт каталог при первом письме и не ломает имя файла спецсимволами', async () => {
    await rm(dir, { recursive: true, force: true });
    const sender = build();

    const delivery = await sender.send({ to: 'a+b@example.com', subject: 'Test', text: 'hi' });

    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect(delivery.messageId).toContain('a-b-example.com');
  });

  it('пишет ASCII-тему без кодирования', async () => {
    const sender = build();

    const delivery = await sender.send({ to: 'anna@example.com', subject: 'Welcome', text: 'hi' });
    const eml = await readFile(join(dir, delivery.messageId), 'utf8');

    expect(eml).toContain('Subject: Welcome');
  });
});
