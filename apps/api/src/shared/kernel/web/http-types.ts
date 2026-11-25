export interface CookieOptions {
  httpOnly?: boolean;
  sameSite?: 'lax' | 'strict' | 'none';
  secure?: boolean;
  domain?: string;
  path?: string;
  maxAge?: number;
}

export interface HttpRequestLike {
  headers: Record<string, string | string[] | undefined>;
  requestId?: string;
}

/** Минимум от Express Response, который нужен cookie-хелперам, middleware и фильтрам. */
export interface HttpResponseLike {
  cookie(name: string, value: string, options?: CookieOptions): unknown;
  clearCookie(name: string, options?: CookieOptions): unknown;
  setHeader(name: string, value: string): unknown;
  status(code: number): { json(body: unknown): void };
}

export type NextFunctionLike = (error?: unknown) => void;