import { z } from "zod";

/** Error codes and HTTP statuses from docs/API.md §5. */
export const ERRORS = {
  invalid_request: 400,
  invalid_key: 401,
  unauthorized: 401,
  origin_not_allowed: 403,
  forbidden: 403,
  not_found: 404,
  file_too_large: 413,
  rate_limited: 429,
  quota_exceeded: 429,
  internal_error: 500,
} as const;

export type ErrorCode = keyof typeof ERRORS;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = "AppError";
  }
  get status() {
    return ERRORS[this.code];
  }
}

/** Map any thrown value to the public error shape. Unknown errors never leak details. */
export function toErrorResponse(err: unknown, extraHeaders: HeadersInit = {}): Response {
  let appErr: AppError;
  if (err instanceof AppError) appErr = err;
  else if (err instanceof z.ZodError) appErr = new AppError("invalid_request", z.prettifyError(err));
  else {
    console.error("[api] unhandled error", err);
    appErr = new AppError("internal_error", "Something went wrong. Please try again.");
  }
  const headers = new Headers(extraHeaders);
  for (const [k, v] of Object.entries(appErr.headers)) headers.set(k, v);
  return Response.json({ error: { code: appErr.code, message: appErr.message } }, { status: appErr.status, headers });
}
