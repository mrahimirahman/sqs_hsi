import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DisplaySnapshot, provideQmsApi } from '@hqs/api';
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
import { TV_CONFIG, TvConfig } from './tv-config';
import { TvStore } from './tv.store';
import { TV_TRANSLATIONS } from './tv.translations';

const snapshot: DisplaySnapshot = {
  stations: [
    { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' },
    { id: 'PHM-OP', name: 'Farmasi pesakit luar', type: 'PHARMACY' },
  ],
  now_calling: [
    {
      ticket: 'A0005',
      station_id: 'CLN-ORT',
      station_name: { ms: 'Klinik Ortopedik', en: 'Orthopaedic clinic' },
      service_point_label: 'Room 3',
      priority: false,
      at: '2026-12-06T02:10:00Z',
    },
  ],
  recent: [
    { ticket: 'A0004', station_id: 'CLN-ORT', service_point_label: 'Room 1', at: '2026-12-06T02:08:00Z' },
    { ticket: 'A0003', station_id: 'CLN-ORT', service_point_label: 'Room 2', at: '2026-12-06T02:06:00Z' },
    { ticket: 'P0001', station_id: 'CLN-ORT', service_point_label: 'Room 3', priority: true, at: '2026-12-06T02:04:00Z' },
    { ticket: 'A0002', station_id: 'CLN-ORT', service_point_label: 'Room 1', at: '2026-12-06T02:02:00Z' },
    { ticket: 'B0010', station_id: 'PHM-OP', service_point_label: 'Counter 2', at: '2026-12-06T02:05:00Z' },
  ],
  updated_at: '2026-12-06T02:10:30Z',
};

/** A snapshot the way a leaky server might send it: extra patient fields that must never render. */
const leakySnapshot = {
  ...snapshot,
  now_calling: snapshot.now_calling?.map((c) => ({
    ...c,
    patient: { name: 'Nur Aina binti Rahim', mrn: 'HSI10255' },
    mrn: 'HSI10255',
  })),
} as DisplaySnapshot;

const called = (ticket: string, room: { id: string; label: string }, at: string): SseEvent => ({
  id: at,
  type: 'entry.called',
  data: {
    ticket,
    station_id: 'CLN-ORT',
    status: 'CALLED',
    call_count: 1,
    at,
    service_point: room,
  },
});

/** Let promise chains and rxjs timers resolve, then the zoneless scheduler run change detection. */
async function settle(fixture?: ComponentFixture<unknown>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture?.whenStable();
}

describe('TvStore', () => {
  let store: TvStore;

  beforeEach(() => {
    store = new TvStore();
    store.setSnapshot(snapshot);
  });

  it('folds the snapshot into one column per station with at most three recent calls', () => {
    const [ort, phm] = store.columns();
    expect(store.columns()).toHaveLength(2);
    expect(ort.station.id).toBe('CLN-ORT');
    expect(ort.nowCalling.map((c) => c.ticket)).toEqual(['A0005']);
    expect(ort.nowCalling[0].service_point_label).toBe('Room 3');
    expect(ort.recent.map((c) => c.ticket)).toEqual(['A0004', 'A0003', 'P0001']);
    expect(ort.names['en']).toBe('Orthopaedic clinic');
    expect(phm.recent.map((c) => c.ticket)).toEqual(['B0010']);
    expect(phm.nowCalling).toEqual([]);
  });

  it('never infers priority from the ticket letter (letters name series, not priority)', () => {
    store.apply(called('B0157', { id: 'ORT-R1', label: 'Room 1' }, '2026-12-06T02:12:00Z'));
    expect(store.columns()[0].nowCalling[0]).toMatchObject({ ticket: 'B0157' });
    expect(store.columns()[0].nowCalling[0].priority).toBeUndefined();

    store.apply({
      type: 'display.announce',
      data: { ticket: 'B0157', service_point_label: 'Room 1', station_id: 'CLN-ORT', priority: false, series: 'B' },
    });
    expect(store.columns()[0].nowCalling[0].priority).toBe(false);
  });

  it('keeps the series name and counters from the announce event for the registration TV', () => {
    store.apply(called('C0009', { id: 'REG-C8', label: 'Counter 8' }, '2026-12-06T02:12:00Z'));
    store.apply({
      type: 'display.announce',
      data: { ticket: 'C0009', service_point_label: 'Counter 8', station_id: 'CLN-ORT', priority: true, series: 'C',
        series_name: { ms: 'Pangkal 3', en: 'Series 3' }, counters: { ms: 'Kaunter 8–10', en: 'Counters 8–10' } },
    } as never);
    expect(store.columns()[0].nowCalling[0]).toMatchObject({
      ticket: 'C0009', series_name: { ms: 'Pangkal 3', en: 'Series 3' }, counters: { ms: 'Kaunter 8–10', en: 'Counters 8–10' },
    });
  });

  it('takes priority from the announce event for a C-series ticket', () => {
    store.apply(called('C0009', { id: 'ORT-R2', label: 'Room 2' }, '2026-12-06T02:12:00Z'));
    store.apply({
      type: 'display.announce',
      data: { ticket: 'C0009', service_point_label: 'Room 2', station_id: 'CLN-ORT', priority: true, series: 'C' },
    });
    expect(store.columns()[0].nowCalling[0]).toMatchObject({ ticket: 'C0009', priority: true });
    expect(store.announcement()).toMatchObject({ ticket: 'C0009', priority: true });
  });

  it('puts entry.called first and moves the room’s previous ticket to recent (newest first)', () => {
    store.apply(called('A0007', { id: 'ORT-R3', label: 'Room 3' }, '2026-12-06T02:12:00Z'));
    const ort = store.columns()[0];
    expect(ort.nowCalling.map((c) => c.ticket)).toEqual(['A0007']);
    expect(ort.nowCalling[0].service_point_label).toBe('Room 3');
    expect(ort.recent.map((c) => c.ticket)).toEqual(['A0005', 'A0004', 'A0003']);
    expect(store.flashOf('A0007')).toBe(1);
    expect(store.flashOf('A0005')).toBe(0);
  });

  it('keeps calls at other rooms side by side, newest first', () => {
    store.apply(called('A0007', { id: 'ORT-R1', label: 'Room 1' }, '2026-12-06T02:12:00Z'));
    const ort = store.columns()[0];
    expect(ort.nowCalling.map((c) => c.ticket)).toEqual(['A0007', 'A0005']);
    expect(ort.recent.map((c) => c.ticket)).toEqual(['A0004', 'A0003', 'P0001']);
  });

  it('moves a no-show to recent and brings it back on recall with a new flash', () => {
    store.apply(called('A0007', { id: 'ORT-R1', label: 'Room 1' }, '2026-12-06T02:12:00Z'));
    store.apply({
      type: 'entry.no_show',
      data: { ticket: 'A0007', station_id: 'CLN-ORT', status: 'NO_SHOW', at: '2026-12-06T02:14:00Z' },
    });
    let ort = store.columns()[0];
    expect(ort.nowCalling.map((c) => c.ticket)).toEqual(['A0005']);
    expect(ort.recent[0]).toMatchObject({ ticket: 'A0007', status: 'NO_SHOW' });

    store.apply({
      ...called('A0007', { id: 'ORT-R1', label: 'Room 1' }, '2026-12-06T02:15:00Z'),
      type: 'entry.recalled',
    });
    ort = store.columns()[0];
    expect(ort.nowCalling.map((c) => c.ticket)).toEqual(['A0007', 'A0005']);
    expect(ort.recent.map((c) => c.ticket)).not.toContain('A0007');
    expect(store.flashOf('A0007')).toBe(2);
  });

  it('folds queue.updated, station.status, display.announce and heartbeat', () => {
    store.apply({ type: 'queue.updated', data: { station_id: 'CLN-ORT', waiting: 7, at: 'x' } });
    store.apply({ type: 'station.status', data: { station_id: 'PHM-OP', status: 'PAUSED' } });
    store.apply({
      type: 'display.announce',
      data: {
        ticket: 'A0005',
        service_point_label: 'Room 3',
        station_id: 'CLN-ORT',
        station_name: { ms: 'Klinik Ortopedik', en: 'Orthopaedic clinic' },
      },
    });
    store.apply({ type: 'heartbeat', data: { at: '2026-12-06T02:16:00Z' } });
    const [ort, phm] = store.columns();
    expect(ort.waiting).toBe(7);
    expect(phm.status).toBe('PAUSED');
    expect(store.announcement()).toMatchObject({ ticket: 'A0005', seq: 1 });
    expect(store.lastHeartbeat()).toBe('2026-12-06T02:16:00Z');
    store.clearAnnouncement(1);
    expect(store.announcement()).toBeNull();
  });

  it('copies ticket, station and room only, never patient fields', () => {
    store.setSnapshot(leakySnapshot);
    const json = JSON.stringify(store.columns());
    expect(json).toContain('A0005');
    expect(json).not.toContain('Nur Aina');
    expect(json).not.toContain('HSI10255');
    expect(json).not.toContain('patient');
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

const config: TvConfig = {
  apiBase: '/api/v1',
  deviceId: 'tv-1',
  deviceKey: 'dev-tv-1',
  pollIntervalMs: 5000,
};

describe('App (TV display)', () => {
  let http: HttpTestingController;
  let sse: FakeSseClient;
  let fixture: ComponentFixture<App>;

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(async () => {
    localStorage.clear();
    sse = new FakeSseClient();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideQmsApi({ baseUrl: config.apiBase, deviceKey: config.deviceKey, deviceId: config.deviceId }),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(TV_TRANSLATIONS),
        { provide: TV_CONFIG, useValue: config },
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

  it('loads the snapshot with the device key, opens the stream and renders numbers only', async () => {
    const req = http.expectOne('/api/v1/device/displays/tv-1/snapshot');
    expect(req.request.headers.get('X-Device-Key')).toBe('dev-tv-1');
    req.flush(leakySnapshot);
    await settle(fixture);

    expect(sse.streamUrl).toBe('/api/v1/device/displays/tv-1/stream');
    expect(sse.headers['X-Device-Key']).toBe('dev-tv-1');

    const columns = (fixture.nativeElement as HTMLElement).querySelectorAll('app-station-column');
    expect(columns).toHaveLength(2);
    expect(text()).toContain('Hospital Sultan Ismail');
    expect(text()).toContain('Klinik Ortopedik');
    expect(text()).toContain('Sedang dipanggil');
    expect(text()).toContain('Now calling');
    expect(text()).toContain('A0005');
    expect(text()).toContain('Bilik 3');
    expect(text()).toContain('A0004');
    expect(text()).toContain('P0001');
    expect(text()).not.toContain('A0002'); // only three recent per station
    expect(text()).not.toContain('Nur Aina');
    expect(text()).not.toContain('HSI10255');
  });

  it('shows a live call at once, flashes it and runs the announcement ticker', async () => {
    http.expectOne('/api/v1/device/displays/tv-1/snapshot').flush(snapshot);
    sse.connection.setState('live');
    await settle(fixture);
    expect(text()).toContain('Langsung');

    sse.connection.emit(called('A0007', { id: 'ORT-R3', label: 'Room 3' }, '2026-12-06T02:12:00Z'));
    sse.connection.emit({
      type: 'display.announce',
      data: {
        ticket: 'A0007',
        service_point_label: 'Room 3',
        station_id: 'CLN-ORT',
        station_name: { ms: 'Klinik Ortopedik', en: 'Orthopaedic clinic' },
      },
    });
    sse.connection.emit({ type: 'station.status', data: { station_id: 'PHM-OP', status: 'PAUSED' } });
    await settle(fixture);

    const host = fixture.nativeElement as HTMLElement;
    const flashed = host.querySelector('.call--flash');
    expect(flashed?.textContent).toContain('A0007');
    expect(flashed?.textContent).toContain('Bilik 3');
    expect(host.querySelector('.tv-ticker')?.textContent).toContain('A0007');
    expect(host.querySelector('[data-station="PHM-OP"]')?.textContent).toContain('Dijeda');
    // A0005 (same room) has moved to the top of the recent list; the oldest one dropped off.
    const recent = host.querySelector('[data-station="CLN-ORT"] .recent')?.textContent ?? '';
    expect(recent).toContain('A0005');
    expect(recent).toContain('A0003');
    expect(recent).not.toContain('P0001');
  });

  it('shows the Keutamaan chip for a C-series ticket with priority, not for a B one', async () => {
    http.expectOne('/api/v1/device/displays/tv-1/snapshot').flush({
      ...snapshot,
      now_calling: [
        { ticket: 'C0009', station_id: 'CLN-ORT', service_point_label: 'Room 2', priority: true, at: '2026-12-06T02:12:00Z' },
        { ticket: 'B0157', station_id: 'CLN-ORT', service_point_label: 'Room 1', priority: false, at: '2026-12-06T02:11:00Z' },
      ],
    });
    await settle(fixture);
    const calls = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.call'));
    const c = calls.find((el) => el.textContent?.includes('C0009'));
    const b = calls.find((el) => el.textContent?.includes('B0157'));
    expect(c?.querySelector('.call__priority')?.textContent).toContain('Keutamaan');
    expect(b?.querySelector('.call__priority')).toBeNull();
  });

  it('polls the snapshot while the stream is down and shows the limited-mode chip', async () => {
    http.expectOne('/api/v1/device/displays/tv-1/snapshot').flush(snapshot);
    await settle(fixture);
    expect(text()).not.toContain('Mod terhad');

    sse.connection.setState('polling');
    await settle(fixture);
    const poll = http.expectOne('/api/v1/device/displays/tv-1/snapshot');
    expect(poll.request.headers.get('X-Device-Key')).toBe('dev-tv-1');
    poll.flush({
      ...snapshot,
      now_calling: [
        { ticket: 'A0009', station_id: 'CLN-ORT', service_point_label: 'Room 2', at: '2026-12-06T02:20:00Z' },
      ],
    });
    await settle(fixture);
    expect(text()).toContain('Mod terhad');
    expect(text()).toContain('Limited mode');
    expect(text()).toContain('A0009');
    expect(text()).toContain('Dikemas kini setiap 5 saat');

    sse.connection.setState('live');
    await settle(fixture);
    expect(text()).not.toContain('Mod terhad');
    expect(text()).toContain('Langsung');
  });
});
