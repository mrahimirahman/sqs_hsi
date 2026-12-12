import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DoorSnapshot, provideQmsApi } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import {
  FetchStreamOptions,
  PollingOptions,
  pollWhileDown,
  SseClient,
  SseConnection,
  SseConnectionError,
  SseConnectionState,
  SseEvent,
} from '@hqs/sse';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { App } from './app';
import { DOOR_CONFIG, DoorConfig } from './door-config';
import { DoorStore } from './door.store';
import { DOOR_TRANSLATIONS } from './door.translations';

const snapshot: DoorSnapshot = {
  service_point: { id: 'ORT-R3', label: 'Room 3' },
  station: { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' },
  current: 'A0007',
  next: ['A0008', 'P0002', 'A0009'],
  updated_at: '2026-12-06T02:12:30Z',
};

/** As a leaky server might send it: a staff name (allowed) and patient fields (never shown). */
const leakySnapshot = {
  ...snapshot,
  staff_name: 'Dr. Farah Hanim',
  patient: { name: 'Nur Aina binti Rahim', mrn: 'HSI10255' },
  current_patient: 'Nur Aina binti Rahim',
} as DoorSnapshot;

const entry = (type: string, ticket: string, status: string, at: string): SseEvent => ({
  id: at,
  type,
  data: {
    ticket,
    station_id: 'CLN-ORT',
    status,
    call_count: 1,
    at,
    service_point: { id: 'ORT-R3', label: 'Room 3' },
  },
});

/** Let promise chains and rxjs timers resolve, then the zoneless scheduler run change detection. */
async function settle(fixture?: ComponentFixture<unknown>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture?.whenStable();
}

describe('DoorStore', () => {
  let store: DoorStore;

  beforeEach(() => {
    store = new DoorStore();
    store.setSnapshot(snapshot);
  });

  it('shows the snapshot: room, station, called ticket and the next two', () => {
    expect(store.servicePoint()?.label).toBe('Room 3');
    expect(store.station()?.name).toBe('Klinik Ortopedik');
    expect(store.current()).toBe('A0007');
    expect(store.status()).toBe('called');
    expect(store.nextUp()).toEqual(['A0008', 'P0002']);
  });

  it('flips to serving on entry.serving and clears on entry.done', () => {
    store.apply(entry('entry.serving', 'A0007', 'SERVING', '2026-12-06T02:13:00Z'));
    expect(store.status()).toBe('serving');
    expect(store.current()).toBe('A0007');

    store.apply(entry('entry.done', 'A0007', 'DONE', '2026-12-06T02:20:00Z'));
    expect(store.status()).toBe('free');
    expect(store.current()).toBeNull();
  });

  it('keeps the serving status across a snapshot re-sync of the same ticket', () => {
    store.apply(entry('entry.serving', 'A0007', 'SERVING', '2026-12-06T02:13:00Z'));
    store.setSnapshot({ ...snapshot, updated_at: '2026-12-06T02:14:00Z' });
    expect(store.status()).toBe('serving');
    store.setSnapshot({ ...snapshot, current: 'A0008', updated_at: '2026-12-06T02:21:00Z' });
    expect(store.status()).toBe('called');
    expect(store.current()).toBe('A0008');
  });

  it('shows a new call, drops it from next and counts a flash; a no-show clears it', () => {
    store.apply(entry('entry.done', 'A0007', 'DONE', '2026-12-06T02:20:00Z'));
    store.apply(entry('entry.called', 'A0008', 'CALLED', '2026-12-06T02:21:00Z'));
    expect(store.current()).toBe('A0008');
    expect(store.status()).toBe('called');
    expect(store.nextUp()).toEqual(['P0002', 'A0009']);
    expect(store.flashSeq()).toBe(1);

    store.apply(entry('entry.recalled', 'A0008', 'CALLED', '2026-12-06T02:22:00Z'));
    expect(store.flashSeq()).toBe(2);

    store.apply(entry('entry.no_show', 'A0008', 'NO_SHOW', '2026-12-06T02:24:00Z'));
    expect(store.status()).toBe('free');
  });

  it('ignores done events for another ticket and folds queue.updated and heartbeat', () => {
    store.apply(entry('entry.done', 'A0001', 'DONE', '2026-12-06T02:20:00Z'));
    expect(store.current()).toBe('A0007');
    store.apply({ type: 'queue.updated', data: { station_id: 'CLN-ORT', waiting: 4, at: 'x' } });
    store.apply({ type: 'heartbeat', data: { at: '2026-12-06T02:25:00Z' } });
    expect(store.waiting()).toBe(4);
    expect(store.lastHeartbeat()).toBe('2026-12-06T02:25:00Z');
  });

  it('goes on break on service_point.paused and back on resumed; another room is ignored', () => {
    const pause = (type: string, id = 'ORT-R3'): SseEvent => ({
      type,
      data: { station_id: 'CLN-ORT', service_point: { id, label: 'Room' }, reason: 'Solat', at: '2026-12-06T02:30:00Z' },
    });
    store.apply(entry('entry.done', 'A0007', 'DONE', '2026-12-06T02:20:00Z'));
    store.apply(pause('service_point.paused', 'ORT-R4'));
    expect(store.paused()).toBe(false);
    store.apply(pause('service_point.paused'));
    expect(store.status()).toBe('paused');
    expect(store.pauseReason()).toBe('Solat');
    store.apply(pause('service_point.resumed'));
    expect(store.status()).toBe('free');
    expect(store.pauseReason()).toBeNull();
    store.setSnapshot({ ...snapshot, current: null, paused: true });
    expect(store.status()).toBe('paused');
  });

  it('reads the staff name but never a patient field', () => {
    store.setSnapshot(leakySnapshot);
    expect(store.staffName()).toBe('Dr. Farah Hanim');
    const json = JSON.stringify({
      sp: store.servicePoint(),
      station: store.station(),
      current: store.current(),
      next: store.next(),
      staff: store.staffName(),
    });
    expect(json).not.toContain('Nur Aina');
    expect(json).not.toContain('HSI10255');
  });
});

class FakeConnection implements SseConnection {
  private readonly events = new Subject<SseEvent>();
  private readonly states = new BehaviorSubject<SseConnectionState>('connecting');
  readonly events$ = this.events.asObservable();
  readonly state$ = this.states.asObservable();
  readonly state = signal<SseConnectionState>('connecting');
  readonly lastError = signal<SseConnectionError | null>(null);
  readonly lastEventId = signal<string | undefined>(undefined);

  emit(event: SseEvent): void {
    this.events.next(event);
  }

  setState(state: SseConnectionState): void {
    this.state.set(state);
    this.states.next(state);
  }

  close(): void {
    this.setState('closed');
    this.events.complete();
  }
}

class FakeSseClient {
  readonly connection = new FakeConnection();
  streamUrl = '';
  headers: Record<string, string> = {};

  fetchStream(url: string, options: FetchStreamOptions = {}): SseConnection {
    this.streamUrl = url;
    this.headers =
      typeof options.headers === 'function' ? options.headers() : (options.headers ?? {});
    return this.connection;
  }

  pollWhileDown<T>(
    connection: SseConnection,
    snapshot: () => Promise<T>,
    options: PollingOptions,
  ): Observable<T> {
    return pollWhileDown(connection.state$, snapshot, options);
  }
}

const config: DoorConfig = {
  apiBase: '/api/v1',
  deviceId: 'door-1',
  deviceKey: 'dev-door-1',
  servicePointId: 'ORT-R3',
  pollIntervalMs: 5000,
};

describe('App (door display)', () => {
  let http: HttpTestingController;
  let sse: FakeSseClient;
  let fixture: ComponentFixture<App>;

  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  const status = () => host().querySelector('.door')?.getAttribute('data-status');

  beforeEach(async () => {
    localStorage.clear();
    sse = new FakeSseClient();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideQmsApi({ baseUrl: config.apiBase, deviceKey: config.deviceKey, deviceId: config.deviceId }),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(DOOR_TRANSLATIONS),
        { provide: DOOR_CONFIG, useValue: config },
        { provide: SseClient, useValue: sse },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(App);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('renders room, station, the called ticket and "Sila masuk"; the doctor but no patient', async () => {
    const req = http.expectOne('/api/v1/device/doors/ORT-R3/snapshot');
    expect(req.request.headers.get('X-Device-Key')).toBe('dev-door-1');
    req.flush(leakySnapshot);
    await settle(fixture);

    expect(sse.streamUrl).toBe('/api/v1/device/doors/ORT-R3/stream');
    expect(sse.headers['X-Device-Key']).toBe('dev-door-1');

    expect(text()).toContain('Bilik 3 · Klinik Ortopedik');
    expect(text()).toContain('Room 3');
    expect(text()).toContain('A0007');
    expect(text()).toContain('Sila masuk');
    expect(text()).toContain('Please enter');
    expect(text()).toContain('Dr. Farah Hanim');
    expect(text()).toContain('A0008');
    expect(text()).toContain('P0002');
    expect(text()).not.toContain('A0009'); // only the next two
    expect(text()).not.toContain('Nur Aina');
    expect(text()).not.toContain('HSI10255');
    expect(status()).toBe('called');
  });

  it('entry.serving flips the status word and entry.done clears the room', async () => {
    http.expectOne('/api/v1/device/doors/ORT-R3/snapshot').flush(snapshot);
    sse.connection.setState('live');
    await settle(fixture);
    expect(text()).toContain('Langsung');

    sse.connection.emit(entry('entry.serving', 'A0007', 'SERVING', '2026-12-06T02:13:00Z'));
    await settle(fixture);
    expect(text()).toContain('Sedang dirawat');
    expect(text()).toContain('In consultation');
    expect(text()).not.toContain('Sila masuk');
    expect(status()).toBe('serving');

    sse.connection.emit(entry('entry.done', 'A0007', 'DONE', '2026-12-06T02:20:00Z'));
    await settle(fixture);
    expect(text()).toContain('Kosong');
    expect(text()).toContain('Free');
    expect(text()).not.toContain('A0007');
    expect(status()).toBe('free');

    sse.connection.emit(entry('entry.called', 'A0008', 'CALLED', '2026-12-06T02:21:00Z'));
    await settle(fixture);
    expect(host().querySelector('.door-ticket--flash')?.textContent).toContain('A0008');
    expect(text()).toContain('Sila masuk');
  });

  it('polls the snapshot while the stream is down and shows the limited-mode chip', async () => {
    http.expectOne('/api/v1/device/doors/ORT-R3/snapshot').flush(snapshot);
    await settle(fixture);
    expect(text()).not.toContain('Mod terhad');

    sse.connection.setState('polling');
    await settle(fixture);
    http
      .expectOne('/api/v1/device/doors/ORT-R3/snapshot')
      .flush({ ...snapshot, current: 'A0008', next: ['P0002'] });
    await settle(fixture);
    expect(text()).toContain('Mod terhad');
    expect(text()).toContain('Limited mode');
    expect(text()).toContain('A0008');
    expect(text()).not.toContain('A0007');

    sse.connection.setState('live');
    await settle(fixture);
    expect(text()).not.toContain('Mod terhad');
  });
  it('shows "Rehat" with no number while the room is on break (API-S23), then resumes', async () => {
    http.expectOne('/api/v1/device/doors/ORT-R3/snapshot').flush({ ...snapshot, current: null, paused: true, paused_at: '2026-12-06T02:30:00Z' });
    await settle(fixture);
    expect(status()).toBe('paused');
    expect(host().querySelector('[data-testid="door-paused"]')).not.toBeNull();
    expect(host().querySelector('[data-testid="door-paused-badge"]')?.textContent).toContain('Rehat');
    expect(text()).toContain('On break');
    expect(text()).toContain('Sila tunggu');
    expect(text()).toContain('A0008'); // the next tickets stay in the footer
    expect(text()).not.toContain('Kosong');

    sse.connection.setState('live');
    sse.connection.emit({ type: 'service_point.resumed', data: { station_id: 'CLN-ORT', service_point: { id: 'ORT-R3', label: 'Room 3' } } });
    await settle(fixture);
    expect(host().querySelector('[data-testid="door-paused"]')).toBeNull();
    expect(status()).toBe('free');
    expect(text()).toContain('Kosong');
  });
});
