import { randomUUID } from 'node:crypto';
import type { HttpRequestLike, NextFunctionLike } from './http-types.js';

export const REQUEST_ID_HEADER = 'x-request-id';

/** Только то, что пришло от клиента без спецсимволов: остальное заменяется своим id. */
const REQUEST_ID_PATTERN = /^[\w.:-]{1,128}$/;

interface ResponseWithHeadersLike {
  setHeader(name: string, value: string): unknown;
}

export function requestIdMiddleware(
  request: HttpRequestLike,
  response: ResponseWithHeadersLike,
  next: NextFunctionLike,
): void {
  const incoming = request.headers[REQUEST_ID_HEADER];
  const headerValue = Array.isArray(incoming) ? incoming[0] : incoming;
  const requestId = headerValue && REQUEST_ID_PATTERN.test(headerValue) ? headerValue : randomUUID();

  request.requestId = requestId;
  response.setHeader(REQUEST_ID_HEADER, requestId);
  next();
}