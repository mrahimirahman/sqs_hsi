import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { QMS_API_CONFIG } from './config';
import { ApiError } from './problem';

export interface RequestOptions {
  headers?: Record<string, string | undefined>;
  params?: Record<string, string | number | boolean | undefined>;
}

/**
 * Thin wrapper over HttpClient shared by the API services: builds URLs from the configured base,
 * drops undefined headers/params and converts failures into `ApiError`.
 */
@Injectable({ providedIn: 'root' })
export class ApiHttp {
  private readonly http = inject(HttpClient);
  readonly config = inject(QMS_API_CONFIG);

  /** Absolute or root-relative URL for an API path (`/public/visits/x` -> `/api/v1/public/visits/x`). */
  url(path: string): string {
    return `${this.config.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.run(
      firstValueFrom(this.http.get<T>(this.url(path), this.build(options))),
    );
  }

  post<T>(path: string, body: unknown, options?: RequestOptions): Promise<T> {
    return this.run(
      firstValueFrom(
        this.http.post<T>(this.url(path), body ?? {}, this.build(options)),
      ),
    );
  }

  put<T>(path: string, body: unknown, options?: RequestOptions): Promise<T> {
    return this.run(
      firstValueFrom(
        this.http.put<T>(this.url(path), body ?? {}, this.build(options)),
      ),
    );
  }

  /** `body` for endpoints that identify what to remove in the request body (e.g. a push endpoint, API-P07/P17). */
  delete<T>(path: string, options?: RequestOptions, body?: unknown): Promise<T> {
    return this.run(
      firstValueFrom(
        this.http.delete<T>(this.url(path), { ...this.build(options), body }),
      ),
    );
  }

  private async run<T>(request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (err) {
      throw ApiError.from(err);
    }
  }

  private build(options?: RequestOptions) {
    let headers = new HttpHeaders({ Accept: 'application/json, application/problem+json' });
    for (const [key, value] of Object.entries(options?.headers ?? {})) {
      if (value !== undefined && value !== '') headers = headers.set(key, value);
    }
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(options?.params ?? {})) {
      if (value !== undefined) params[key] = String(value);
    }
    return { headers, params };
  }
}

/** Random key for `Idempotency-Key` headers. */
export function idempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
