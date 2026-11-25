import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../shared/kernel/config/index.js';
import { JoseTokenIssuer } from './jose-token-issuer.js';

const SECRET = 'a'.repeat(32);

const config = loadConfig({
  NODE_ENV: 'test',
  APP_PUBLIC_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://localhost:5432/test',
  AUTH_DEV_JWT_SECRET: SECRET,
  AUTH_ACCESS_TTL: '1h',
});

const user = { userId: 'u1', email: 'anna@example.com', roles: ['BUYER'] as const };

describe('JoseTokenIssuer', () => {
  it('выпускает и проверяет токен с sub, email и roles', async () => {
    const issuer = new JoseTokenIssuer(config);
    const token = await issuer.issue({ ...user, roles: ['BUYER', 'SELLER'] });

    await expect(issuer.verify(token)).resolves.toEqual({
      userId: 'u1',
      email: 'anna@example.com',
      roles: ['BUYER', 'SELLER'],
    });
  });

  it('не принимает токен с другой подписью', async () => {
    const issuer = new JoseTokenIssuer(config);
    const other = new JoseTokenIssuer(
      loadConfig({
        NODE_ENV: 'test',
        APP_PUBLIC_URL: 'http://localhost:3000',
        DATABASE_URL: 'postgresql://localhost:5432/test',
        AUTH_DEV_JWT_SECRET: 'b'.repeat(32),
      }),
    );

    const foreign = await other.issue({ ...user, roles: ['BUYER'] });

    await expect(issuer.verify(foreign)).resolves.toBeNull();
  });

  it('не принимает просроченный токен', async () => {
    const issuer = new JoseTokenIssuer(config);
    const now = Math.floor(Date.now() / 1000);
    const expired = await new SignJWT({ email: user.email, roles: ['BUYER'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.userId)
      .setIssuedAt(now - 120)
      .setExpirationTime(now - 60)
      .sign(new TextEncoder().encode(SECRET));

    await expect(issuer.verify(expired)).resolves.toBeNull();
  });

  it('отбрасывает неизвестные роли из payload', async () => {
    const issuer = new JoseTokenIssuer(config);
    const forged = await new SignJWT({ email: user.email, roles: ['BUYER', 'SUPERUSER'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.userId)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(SECRET));

    await expect(issuer.verify(forged)).resolves.toEqual({
      userId: 'u1',
      email: 'anna@example.com',
      roles: ['BUYER'],
    });
  });
});
