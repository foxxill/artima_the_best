import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  hash as argon2Hash,
  verify as argon2Verify,
  type Options,
} from '@node-rs/argon2';
import { PasswordHasher } from '../domain/ports/password-hasher.js';

/**
 * OWASP-рекомендация для argon2id: 19 MiB, 2 прохода, 1 поток.
 * Алгоритм по умолчанию у `@node-rs/argon2` — argon2id.
 */
const OPTIONS: Options = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

/** Случайный пароль: даже зная исходник, подобрать его нельзя. */
const DUMMY_PASSWORD = randomUUID();

@Injectable()
export class Argon2PasswordHasher extends PasswordHasher {
  private readonly dummy = argon2Hash(DUMMY_PASSWORD, OPTIONS);

  hash(password: string): Promise<string> {
    return argon2Hash(password, OPTIONS);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2Verify(hash, password, OPTIONS);
    } catch {
      // Битый или чужой формат хеша — тот же ответ, что и неверный пароль.
      return false;
    }
  }

  dummyHash(): Promise<string> {
    return this.dummy;
  }
}
