import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  EventSourceConnection,
  EventSourceOptions,
} from './event-source-connection';
import { FetchSseConnection, FetchStreamOptions } from './fetch-connection';
import { pollWhileDown, PollingOptions } from './polling';
import { SseConnection } from './types';

/**
 * Entry point for the apps. Pick `eventSource()` when the URL needs no headers (patient tracker)
 * and `fetchStream()` when it does (device key, staff JWT). Combine either with `pollWhileDown()`
 * to keep a snapshot fresh while the stream is unavailable.
 */
@Injectable({ providedIn: 'root' })
export class SseClient {
  eventSource(url: string, options: EventSourceOptions): SseConnection {
    return new EventSourceConnection(url, options);
  }

  fetchStream(url: string, options: FetchStreamOptions = {}): SseConnection {
    return new FetchSseConnection(url, options);
  }

  pollWhileDown<T>(
    connection: SseConnection,
    snapshot: () => Promise<T>,
    options: PollingOptions,
  ): Observable<T> {
    return pollWhileDown(connection.state$, snapshot, options);
  }
}
