import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { MfaSecretCipher } from '../domain/ports/mfa-secret-cipher.js';

const VERSION = 'v1';
const IV_BYTES = 12;
const ALGORITHM = 'aes-256-gcm';

/**
 * TOTP-секрет в БД только шифртекстом (этап 3.5): AES-256-GCM, ключ — `MFA_SECRET_KEY`
 * или вывод из `JWT_ACCESS_SECRET` (отдельная переменная не обязательна для стенда).
 * Формат: `v1:<iv>:<tag>:<ciphertext>` в base64 — версия оставляет путь к ротации ключа.
 */
@Injectable()
export class AesGcmMfaSecretCipher extends MfaSecretCipher {
  private readonly key: Buffer;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super();
    const source = config.MFA_SECRET_KEY ?? `artima:mfa:${config.JWT_ACCESS_SECRET}`;
    this.key = createHash('sha256').update(source, 'utf8').digest();
  }

  encrypt(plain: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(
      ':',
    );
  }

  decrypt(encrypted: string): string {
    const [version, iv, tag, data] = encrypted.split(':');
    if (version !== VERSION || !iv || !tag || !data) {
      throw new Error('MFA_SECRET_UNREADABLE');
    }
    const decipher = createDecipheriv(ALGORITHM, this.key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(data, 'base64')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  }
}