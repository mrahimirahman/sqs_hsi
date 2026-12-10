import { BaseConnectionOptions, BaseSseConnection } from './base-connection';
import { parseData } from './parser';

export interface EventSourceOptions extends BaseConnectionOptions {
  /**
   * Named events to listen for (EventSource only delivers names that were subscribed).
   * Unnamed `message` events are always delivered.
   */
  eventTypes: readonly string[];
  withCredentials?: boolean;
}

/**
 * Stream for URLs that need no custom headers (the patient tracker). The browser reconnects by
 * itself and resends `Last-Event-ID`; when it gives up (HTTP error, readyState CLOSED) this class
 * reopens with backoff. While down the state is `polling`.
 */
export class EventSourceConnection extends BaseSseConnection {
  private source: EventSource | undefined;

  constructor(
    private readonly url: string,
    private readonly options: EventSourceOptions,
  ) {
    super(options);
    this.connect();
  }

  protected connect(): void {
    if (typeof EventSource === 'undefined') {
      this.fail({ message: 'EventSource is not available in this browser' }, 30000);
      return;
    }
    const source = new EventSource(this.url, {
      withCredentials: this.options.withCredentials ?? false,
    });
    this.source = source;
    source.onopen = () => this.markLive();
    const types = new Set<string>([...this.options.eventTypes, 'message']);
    for (const type of types) {
      source.addEventListener(type, (raw) => {
        const ev = raw as MessageEvent<string>;
        this.emit({
          id: ev.lastEventId || undefined,
          type: ev.type,
          data: parseData(ev.data ?? ''),
        });
      });
    }
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        // Fatal for the browser (e.g. 404/410 or a failed first connect): retry ourselves.
        this.fail({ message: 'Event stream closed' });
      } else {
        // The browser is reconnecting on its own.
        this.markDown({ message: 'Event stream interrupted' });
      }
    };
  }

  protected teardown(): void {
    if (this.source) {
      this.source.onopen = null;
      this.source.onerror = null;
      this.source.close();
      this.source = undefined;
    }
  }
}
