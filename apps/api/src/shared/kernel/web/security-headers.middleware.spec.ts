import { describe, expect, it, vi } from 'vitest';
import {
  SECURITY_HEADERS,
  securityHeadersMiddleware,
} from './security-headers.middleware.js';

describe('securityHeadersMiddleware', () => {
  it('выставляет базовые заголовки безопасности и вызывает next', () => {
    const headers: Record<string, string> = {};
    const next = vi.fn();

    securityHeadersMiddleware(
      { headers: {} },
      {
        setHeader: (name: string, value: string) => {
          headers[name] = value;
        },
      },
      next,
    );

    expect(headers).toEqual({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    });
    expect(SECURITY_HEADERS['x-content-type-options']).toBe('nosniff');
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });
});