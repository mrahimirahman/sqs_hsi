import { signal } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import {
  SseConnection,
  SseConnectionError,
  SseConnectionState,
  SseEvent,
} from './types';

/** Reconnect delays in ms; the last one repeats. */
export const DEFAULT_BACKOFF_MS = [1000, 2000, 5000, 10000, 20000, 30000];

export interface BaseConnectionOptions {
  /** Reconnect delays; defaults to `DEFAULT_BACKOFF_MS`. */
  backoffMs?: number[];
}

/** State, events and retry scheduling shared by the EventSource and fetch connections. */
export abstract class BaseSseConnection implements SseConnection {
  private readonly eventsSubject = new Subject<SseEvent>();
  private readonly stateSubject = new BehaviorSubject<SseConnectionState>('connecting');
  private readonly stateSignal = signal<SseConnectionState>('connecting');
  private readonly errorSignal = signal<SseConnectionError | null>(null);
  private readonly lastIdSignal = signal<string | undefined>(undefined);
  private readonly backoff: number[];
  private attempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  protected closed = false;

  readonly events$: Observable<SseEvent> = this.eventsSubject.asObservable();
  readonly state$: Observable<SseConnectionState> = this.stateSubject.asObservable();
  readonly state = this.stateSignal.asReadonly();
  readonly lastError = this.errorSignal.asReadonly();
  readonly lastEventId = this.lastIdSignal.asReadonly();

  protected constructor(options?: BaseConnectionOptions) {
    this.backoff = options?.backoffMs?.length ? options.backoffMs : DEFAULT_BACKOFF_MS;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.retryTimer);
    this.teardown();
    this.setState('closed');
    this.eventsSubject.complete();
    this.stateSubject.complete();
  }

  /** Release the underlying EventSource / fetch. */
  protected abstract teardown(): void;

  /** Open (or reopen) the underlying stream. */
  protected abstract connect(): void;

  protected emit(event: SseEvent): void {
    if (this.closed) return;
    if (event.id !== undefined) this.lastIdSignal.set(event.id);
    this.eventsSubject.next(event);
  }

  protected markLive(): void {
    if (this.closed) return;
    this.attempts = 0;
    this.errorSignal.set(null);
    this.setState('live');
  }

  /** Record a failure, switch to `polling` and retry after the next backoff delay. */
  protected fail(error: Omit<SseConnectionError, 'at'>, retryAfterMs?: number): void {
    if (this.closed) return;
    this.errorSignal.set({ ...error, at: new Date() });
    this.setState('polling');
    this.teardown();
    const delay =
      retryAfterMs ?? this.backoff[Math.min(this.attempts, this.backoff.length - 1)];
    this.attempts++;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      if (!this.closed) this.connect();
    }, delay);
  }

  /** The browser is retrying on its own (EventSource); report `polling` without scheduling. */
  protected markDown(error: Omit<SseConnectionError, 'at'>): void {
    if (this.closed) return;
    this.errorSignal.set({ ...error, at: new Date() });
    this.setState('polling');
  }

  private setState(state: SseConnectionState): void {
    if (this.stateSignal() === state) return;
    this.stateSignal.set(state);
    this.stateSubject.next(state);
  }
}
