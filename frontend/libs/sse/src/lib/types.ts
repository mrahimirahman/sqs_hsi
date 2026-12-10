import { Signal } from '@angular/core';
import { Observable } from 'rxjs';

/** One Server-Sent Event. `id` is the backend's outbox sequence; `data` is parsed JSON when possible. */
export interface SseEvent<T = unknown> {
  id?: string;
  type: string;
  data: T;
}

/**
 * - `connecting`: first attempt, nothing received yet
 * - `live`: the stream is open
 * - `polling`: the stream is down and being retried; consumers should poll a snapshot
 * - `closed`: closed by the consumer, no more events
 */
export type SseConnectionState = 'connecting' | 'live' | 'polling' | 'closed';

export interface SseConnectionError {
  /** HTTP status when the server answered (fetch reader only). */
  status?: number;
  message: string;
  at: Date;
}

export interface SseConnection {
  /** Named events (the name is the SSE `event:` field; unnamed events are `message`). */
  readonly events$: Observable<SseEvent>;
  readonly state: Signal<SseConnectionState>;
  readonly state$: Observable<SseConnectionState>;
  /** Last failure, cleared when the stream comes back. */
  readonly lastError: Signal<SseConnectionError | null>;
  /** Last `id:` seen; sent as `Last-Event-ID` on reconnect by the fetch reader. */
  readonly lastEventId: Signal<string | undefined>;
  /** Stops retrying and completes `events$`. */
  close(): void;
}

/** Events of a given type as a typed stream. */
export function ofType<T>(type: string) {
  return (source: Observable<SseEvent>): Observable<SseEvent<T>> =>
    new Observable<SseEvent<T>>((subscriber) =>
      source.subscribe({
        next: (ev) => {
          if (ev.type === type) subscriber.next(ev as SseEvent<T>);
        },
        error: (e) => subscriber.error(e),
        complete: () => subscriber.complete(),
      }),
    );
}
