import { describe, expect, it } from 'vitest';
import { Argon2PasswordHasher } from './argon2-password-hasher.js';

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('хеширует пароль и принимает его обратно', async () => {
    const hash = await hasher.hash('correct horse battery staple');

    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(hasher.verify(hash, 'correct horse battery staple')).resolves.toBe(true);
    await expect(hasher.verify(hash, 'wrong password')).resolves.toBe(false);
  });

  it('не падает на битом хеше', async () => {
    await expect(hasher.verify('not-a-hash', 'password')).resolves.toBe(false);
  });

  it('даёт валидный хеш-пустышку для неизвестного email', async () => {
    const dummy = await hasher.dummyHash();

    expect(dummy).toMatch(/^\$argon2id\$/);
    await expect(hasher.verify(dummy, 'любой пароль')).resolves.toBe(false);
  });
});
