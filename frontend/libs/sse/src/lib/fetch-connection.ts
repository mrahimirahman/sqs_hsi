import { BaseConnectionOptions, BaseSseConnection } from './base-connection';
import { SseParser } from './parser';

export type HeaderSource =
  | Record<string, string>
  | (() => Record<string, string>);

export interface FetchStreamOptions extends BaseConnectionOptions {
  /** Static headers or a function evaluated on every (re)connect, e.g. a device key or Bearer token. */
  headers?: HeaderSource;
  /** Alternative `fetch` (tests, Node). */
  fetch?: typeof fetch;
  /** Fail fast when the server answers 4xx: wait this long before retrying (default 30 s). */
  clientErrorRetryMs?: number;
}

/**
 * Stream reader for URLs that need headers (device key, staff JWT). Reads the response body with
 * `fetch`, parses `text/event-stream` and reconnects with backoff, sending `Last-Event-ID` so the
 * backend replays missed events. While down the state is `polling`.
 */
export class FetchSseConnection extends BaseSseConnection {
  private controller: AbortController | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly url: string,
    private readonly options: FetchStreamOptions = {},
  ) {
    super(options);
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.connect();
  }

  protected connect(): void {
    void this.read();
  }

  protected teardown(): void {
    this.controller?.abort();
    this.controller = undefined;
  }

  private async read(): Promise<void> {
    const controller = new AbortController();
    this.controller = controller;
    const parser = new SseParser();
    try {
      const response = await this.fetchImpl(this.url, {
        method: 'GET',
        headers: this.headers(),
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const clientError = response.status >= 400 && response.status < 500;
        this.fail(
          { status: response.status, message: `HTTP ${response.status}` },
          clientError ? this.options.clientErrorRetryMs ?? 30000 : undefined,
        );
        return;
      }
      this.markLive();
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const event of parser.push(decoder.decode(value, { stream: true }))) {
          this.emit(event);
        }
      }
      for (const event of parser.end()) this.emit(event);
      if (controller.signal.aborted) return;
      // The server ended the stream: reconnect (honouring a `retry:` hint).
      this.fail({ message: 'Event stream ended' }, parser.retryMs);
    } catch (err) {
      if (controller.signal.aborted) return;
      this.fail({ message: err instanceof Error ? err.message : String(err) }, parser.retryMs);
    }
  }

  private headers(): Record<string, string> {
    const extra =
      typeof this.options.headers === 'function'
        ? this.options.headers()
        : (this.options.headers ?? {});
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
      'Cache-Control': 'no-cache',
      ...extra,
    };
    const lastId = this.lastEventId();
    if (lastId !== undefined) headers['Last-Event-ID'] = lastId;
    return headers;
  }
}
