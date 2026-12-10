import { HttpErrorResponse } from '@angular/common/http';

/** RFC 9457 problem details as the QMS emits them (`code` is machine readable, spec/04 §7). */
export interface Problem {
  type?: string;
  title: string;
  status: number;
  detail?: string;
  code: string;
  instance?: string;
  /** BEFORE_WINDOW: when check-in opens. */
  opens_at?: string;
  /** ALREADY_CHECKED_IN: tracker token of the existing visit. */
  tracker_token?: string;
}

/** Problem codes the apps react to. Others are shown generically. */
export const ProblemCodes = {
  AlreadyCheckedIn: 'ALREADY_CHECKED_IN',
  BeforeWindow: 'BEFORE_WINDOW',
  TokenExpired: 'TOKEN_EXPIRED',
  Unauthenticated: 'UNAUTHENTICATED',
  NotFound: 'NOT_FOUND',
  /** Client-side: the request never reached the server or no body came back. */
  Network: 'NETWORK',
} as const;

/** Thrown by every API service; carries the parsed problem when the server sent one. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly problem: Problem;
  /** The underlying HttpErrorResponse or exception. */
  readonly cause?: unknown;

  constructor(problem: Problem, cause?: unknown) {
    super(problem.detail || problem.title);
    this.cause = cause;
    this.name = 'ApiError';
    this.status = problem.status;
    this.code = problem.code;
    this.problem = problem;
  }

  is(code: string): boolean {
    return this.code === code;
  }

  static from(err: unknown): ApiError {
    if (err instanceof ApiError) return err;
    if (err instanceof HttpErrorResponse) {
      const body = parseBody(err.error);
      if (body && typeof body['code'] === 'string') {
        return new ApiError(
          {
            ...body,
            status: typeof body['status'] === 'number' ? body['status'] : err.status,
            title: typeof body['title'] === 'string' ? body['title'] : err.statusText,
            code: body['code'],
          } as Problem,
          err,
        );
      }
      if (err.status === 0) {
        return new ApiError(
          { status: 0, code: ProblemCodes.Network, title: 'Network error' },
          err,
        );
      }
      return new ApiError(
        {
          status: err.status,
          code: codeForStatus(err.status),
          title: err.statusText || `HTTP ${err.status}`,
          detail: typeof err.error === 'string' ? err.error : undefined,
        },
        err,
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    return new ApiError(
      { status: 0, code: ProblemCodes.Network, title: message },
      err,
    );
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

function parseBody(body: unknown): Record<string, unknown> | null {
  if (body && typeof body === 'object') return body as Record<string, unknown>;
  if (typeof body === 'string' && body.trim().startsWith('{')) {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return null;
}

function codeForStatus(status: number): string {
  switch (status) {
    case 401:
      return ProblemCodes.Unauthenticated;
    case 404:
      return ProblemCodes.NotFound;
    case 409:
      return ProblemCodes.AlreadyCheckedIn;
    case 410:
      return ProblemCodes.TokenExpired;
    case 425:
      return ProblemCodes.BeforeWindow;
    default:
      return `HTTP_${status}`;
  }
}
