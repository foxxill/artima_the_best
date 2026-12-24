import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { DomainError } from '../errors/domain-error.js';
import type { HttpRequestLike } from './http-types.js';
import {
  ACCESS_TOKEN_COOKIE,
  CSRF_TOKEN_COOKIE,
  CSRF_TOKEN_HEADER,
} from './auth/auth.constants.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

interface CsrfRequest extends HttpRequestLike {
  method?: string;
  cookies?: Record<string, string | undefined>;
}

/**
 * CSRF-защита по схеме double-submit: значение cookie `csrf_token` должно совпасть
 * с заголовком `x-csrf-token`. Проверяем только небезопасные методы и только когда
 * в запросе есть cookie входа: у гостя красть нечего, а вход и регистрация открыты.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<CsrfRequest>();
    if (SAFE_METHODS.has((request.method ?? 'GET').toUpperCase())) {
      return true;
    }

    const cookies = request.cookies ?? {};
    if (!cookies[ACCESS_TOKEN_COOKIE]) {
      return true;
    }

    const expected = cookies[CSRF_TOKEN_COOKIE] ?? '';
    const actual = headerValue(request.headers[CSRF_TOKEN_HEADER]);
    if (!expected || !actual || !equals(expected, actual)) {
      throw DomainError.forbidden(
        'CSRF_TOKEN_INVALID',
        'Неверный или отсутствующий CSRF-токен',
      );
    }
    return true;
  }
}

function headerValue(raw: string | string[] | undefined): string {
  return (Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '')).trim();
}

function equals(expected: string, actual: string): boolean {
  const left = Buffer.from(expected, 'utf8');
  const right = Buffer.from(actual, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}
