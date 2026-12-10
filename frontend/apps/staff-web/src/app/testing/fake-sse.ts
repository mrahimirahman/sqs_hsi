import { signal } from '@angular/core';
import {
  pollWhileDown,
  PollingOptions,
  SseClient,
  SseConnection,
  SseConnectionError,
  SseConnectionState,
  SseEvent,
} from '@hqs/sse';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

type HeaderSource = Record<string, string> | (() => Record<string, string>);

/** A stream the test drives by hand: `emit()` events, `setState()` to simulate an outage. */
export class FakeSseConnection implements SseConnection {
  private readonly eventsSubject = new Subject<SseEvent>();
  private readonly stateSubject = new BehaviorSubject<SseConnectionState>('connecting');
  private readonly stateSignal = signal<SseConnectionState>('connecting');

  readonly events$: Observable<SseEvent> = this.eventsSubject.asObservable();
  readonly state$: Observable<SseConnectionState> = this.stateSubject.asObservable();
  readonly state = this.stateSignal.asReadonly();
  readonly lastError = signal<SseConnectionError | null>(null).asReadonly();
  readonly lastEventId = signal<string | undefined>(undefined).asReadonly();
  closed = false;

  constructor(
    readonly url: string,
    private readonly headerSource: HeaderSource,
  ) {}

  /** Headers the connection would send on (re)connect. */
  headers(): Record<string, string> {
    return typeof this.headerSource === 'function' ? this.headerSource() : this.headerSource;
  }

  emit(event: SseEvent): void {
    this.eventsSubject.next(event);
  }

  setState(state: SseConnectionState): void {
    this.stateSignal.set(state);
    this.stateSubject.next(state);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.setState('closed');
    this.eventsSubject.complete();
    this.stateSubject.complete();
  }
}

/** Drop-in for `SseClient` in specs; `pollWhileDown` is the real one over the fake state. */
export class FakeSseClient {
  readonly connections: FakeSseConnection[] = [];

  get last(): FakeSseConnection {
    return this.connections[this.connections.length - 1];
  }

  fetchStream(url: string, options: { headers?: HeaderSource } = {}): SseConnection {
    const connection = new FakeSseConnection(url, options.headers ?? {});
    this.connections.push(connection);
    return connection;
  }

  eventSource(url: string): SseConnection {
    return this.fetchStream(url);
  }

  pollWhileDown<T>(
    connection: SseConnection,
    snapshot: () => Promise<T>,
    options: PollingOptions,
  ): Observable<T> {
    return pollWhileDown(connection.state$, snapshot, options);
  }
}

export function provideFakeSse(fake: FakeSseClient) {
  return { provide: SseClient, useValue: fake as unknown as SseClient };
}
