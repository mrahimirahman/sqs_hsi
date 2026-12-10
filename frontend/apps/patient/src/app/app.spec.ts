import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { ApiError, VisitView } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { parseEventStream } from '@hqs/sse';
import { of } from 'rxjs';
import { App } from './app';
import { PATIENT_TRANSLATIONS } from './patient.translations';
import { TrackerPage } from './tracker/tracker.page';
import { TrackerStore } from './tracker/tracker.store';

const visit: VisitView = {
  visit_id: '7d1a7a0e-0000-4000-8000-000000000001',
  ticket: 'A0001',
  status: 'CHECKED_IN',
  current: {
    station: { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' },
    entry_status: 'WAITING',
    position: 3,
    ahead: 2,
    estimate_min: 12,
    now_calling: 'A0004',
    held: false,
  },
  journey: [
    { seq: 1, station: { id: 'LAB-01', name: 'Makmal' }, status: 'DONE' },
    {
      seq: 2,
      station: { id: 'CLN-ORT', name: 'Klinik Ortopedik' },
      status: 'ACTIVE',
      hint: 'go_now',
    },
    { seq: 3, station: { id: 'PHM-OP', name: 'Farmasi' }, status: 'PLANNED', hint: 'next' },
  ],
  presence: 'PHYSICAL',
};

describe('TrackerStore', () => {
  let store: TrackerStore;

  beforeEach(() => {
    store = new TrackerStore();
  });

  it('is loading until a snapshot arrives, then waiting', () => {
    expect(store.view()).toBe('loading');
    store.setVisit(visit);
    expect(store.view()).toBe('waiting');
    expect(store.visit()?.current?.ahead).toBe(2);
  });

  it('folds tracker.position into the snapshot', () => {
    store.setVisit(visit);
    const result = store.apply({
      id: '41',
      type: 'tracker.position',
      data: {
        station: { id: 'CLN-ORT', name: 'Klinik Ortopedik' },
        entry_status: 'WAITING',
        ahead: 1,
        estimate_min: 6,
        now_calling: 'A0005',
        held: false,
      },
    });
    expect(result).toBeUndefined();
    expect(store.visit()?.current?.ahead).toBe(1);
    expect(store.visit()?.current?.now_calling).toBe('A0005');
  });

  it('asks for a refresh when the station changes', () => {
    store.setVisit(visit);
    const result = store.apply({
      type: 'tracker.position',
      data: { station: { id: 'PHM-OP', name: 'Farmasi' }, entry_status: 'WAITING', ahead: 4 },
    });
    expect(result).toBe('refresh');
  });

  it('shows the called screen on tracker.called and the banner after acknowledging', () => {
    store.setVisit(visit);
    store.apply({
      type: 'tracker.called',
      data: {
        ticket: 'A0001',
        service_point_label: 'Bilik 3',
        station_name: { ms: 'Klinik Ortopedik', en: 'Orthopaedic Clinic' },
      },
    });
    expect(store.view()).toBe('called');
    expect(store.servicePointLabel()).toBe('Bilik 3');
    store.acknowledgeCall();
    expect(store.view()).toBe('waiting');
    expect(store.isCalled()).toBe(true);
  });

  it('clears a stale call when the snapshot says the entry moved on', () => {
    store.setVisit(visit);
    store.apply({
      type: 'tracker.called',
      data: { ticket: 'A0001', service_point_label: 'Bilik 3', station_name: {} },
    });
    store.setVisit({
      ...visit,
      current: { ...visit.current, entry_status: 'WAITING', station: { id: 'PHM-OP', name: 'Farmasi' } },
    });
    expect(store.view()).toBe('waiting');
    expect(store.isCalled()).toBe(false);
  });

  it('shows the summary on tracker.done', () => {
    store.setVisit(visit);
    store.apply({
      type: 'tracker.done',
      data: { visit_id: visit.visit_id, ticket: 'A0001', total_min: 58, summary: [] },
    });
    expect(store.view()).toBe('done');
    expect(store.visit()?.summary?.total_min).toBe(58);
  });

  it('reports an expired link on HTTP 410', () => {
    store.setError(
      new ApiError({ status: 410, code: 'TOKEN_EXPIRED', title: 'Gone' }),
    );
    expect(store.view()).toBe('expired');
  });
});

describe('text/event-stream parsing (used by the tracker)', () => {
  it('parses id, event and multi-line data', () => {
    const events = parseEventStream(
      'id: 7\nevent: tracker.position\ndata: {"ahead": 2,\ndata:  "estimate_min": 12}\n\n:keep-alive\n\nevent: heartbeat\ndata: {"at":"2026-12-06T01:00:00Z"}\n\n',
    );
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({
      id: '7',
      type: 'tracker.position',
      data: { ahead: 2, estimate_min: 12 },
    });
    expect(events[1].type).toBe('heartbeat');
  });
});

/** Let the API promise chain resolve and the zoneless scheduler run change detection. */
async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

describe('TrackerPage', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TrackerPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(PATIENT_TRANSLATIONS),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(new Map([['token', 'tok-123']])) },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the snapshot for the token and renders the waiting card in Bahasa Melayu', async () => {
    const fixture = TestBed.createComponent(TrackerPage);
    await fixture.whenStable();

    const requests = http.match('/api/v1/public/visits/tok-123');
    expect(requests.length).toBeGreaterThan(0);
    requests.forEach((req) => req.flush(visit));
    await settle(fixture);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('A0001');
    expect(text).toContain('Sedang menunggu di Klinik Ortopedik');
    expect(text).toContain('Sedang dipanggil: A0004');
    expect(text).toContain('Hidupkan notifikasi (percuma)');
    fixture.destroy();
  });

  it('switches to English with the toggle', async () => {
    const fixture = TestBed.createComponent(TrackerPage);
    await fixture.whenStable();
    http.match('/api/v1/public/visits/tok-123').forEach((req) => req.flush(visit));
    await settle(fixture);

    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Waiting at Klinik Ortopedik',
    );
    fixture.destroy();
  });

  it('shows the expired message on HTTP 410', async () => {
    const fixture = TestBed.createComponent(TrackerPage);
    await fixture.whenStable();
    http.match('/api/v1/public/visits/tok-123').forEach((req) =>
      req.flush(
        { title: 'Gone', status: 410, code: 'TOKEN_EXPIRED', detail: 'This link has expired' },
        { status: 410, statusText: 'Gone' },
      ),
    );
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Link ini telah tamat tempoh',
    );
    fixture.destroy();
  });
});

describe('App', () => {
  it('renders the router outlet', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('router-outlet'),
    ).not.toBeNull();
  });
});
