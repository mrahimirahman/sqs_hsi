import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  from,
  Observable,
  switchMap,
  timer,
} from 'rxjs';
import { SseConnectionState } from './types';

export interface PollingOptions {
  /** Interval between snapshots while the stream is down. */
  intervalMs: number;
  /** Called with each failed snapshot; polling continues. */
  onError?: (error: unknown) => void;
}

/**
 * Polling fallback: while `state$` is `polling`, call `snapshot()` immediately and then every
 * `intervalMs`; stop as soon as the stream is live or closed. Errors go to `onError` and never
 * terminate the observable. Subscribe once per connection and feed the results into the same
 * store the live events update.
 */
export function pollWhileDown<T>(
  state$: Observable<SseConnectionState>,
  snapshot: () => Promise<T>,
  options: PollingOptions,
): Observable<T> {
  return state$.pipe(
    distinctUntilChanged(),
    switchMap((state) =>
      state !== 'polling'
        ? EMPTY
        : timer(0, options.intervalMs).pipe(
            exhaustMap(() =>
              from(snapshot()).pipe(
                catchError((err: unknown) => {
                  options.onError?.(err);
                  return EMPTY;
                }),
              ),
            ),
          ),
    ),
  );
}
