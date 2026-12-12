import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LabBoard, provideQmsApi, StaffSession, StationQueueView } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { FakeSseClient, provideFakeSse } from '../testing/fake-sse';
import { LabPage } from './lab.page';
import { LAB_TRANSLATIONS } from './lab.translations';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const queue: StationQueueView = {
  station: { id: 'LAB-01', name: 'Makmal darah', type: 'LAB', status: 'OPEN' },
  counts: { waiting: 2, called: 1, done: 4, no_show: 0, priority: 0 },
  entries: [
    {
      entry_id: 'l-1',
      ticket: 'A0201',
      status: 'WAITING',
      eligible: true,
      waiting_min: 7,
      patient: { name: 'Aminah Yusof', age: 34, sex: 'F', mrn: 'HSI40001' },
    },
    {
      entry_id: 'l-2',
      ticket: 'A0202',
      status: 'WAITING',
      eligible: true,
      waiting_min: 3,
      patient: { name: 'Chong Wei Ming', age: 40, sex: 'M', mrn: 'HSI40002' },
    },
    {
      entry_id: 'l-3',
      ticket: 'A0199',
      status: 'CALLED',
      eligible: false,
      call_count: 1,
      waiting_min: 12,
      service_point: { id: 'LAB-C2', label: 'Counter 2' },
      patient: { name: 'Devi Raju', age: 29, sex: 'F', mrn: 'HSI40003' },
    },
  ],
  now_calling: [],
};

const info = (tests: string[], extra: Partial<LabBoard['waiting'][number]['lab']> = {}) => ({
  tests,
  fasting: false,
  priority: 'ROUTINE',
  wait_for_result: false,
  ...extra,
});

const board: LabBoard = {
  station: { id: 'LAB-01', name: 'Makmal darah', type: 'LAB' },
  counts: { waiting: 2, called: 1, collected: 1, result_ready: 1 },
  waiting: [
    { entry: queue.entries[0], lab: info(['Gula darah berpuasa', 'Profil lipid'], { fasting: true, fasting_priority: true, wait_for_result: true }) },
    { entry: queue.entries[1], lab: info(['Kiraan darah penuh']) },
  ],
  called: [{ entry: queue.entries[2], lab: info(['HbA1c'], { priority: 'URGENT' }) }],
  missed: [],
  collected: [
    { visit_id: 'v-9', ticket: 'A0190', patient: { name: 'Lim Wei Jian' }, lab: info(['Fungsi buah pinggang'], { wait_for_result: true, collected_at: '2026-12-11T01:10:00Z' }) },
  ],
  result_ready: [
    { visit_id: 'v-8', ticket: 'A0185', patient: { name: 'Tan Mei Ling' }, lab: info(['Fungsi hati'], { result_ready_at: '2026-12-11T01:30:00Z' }) },
  ],
  fasting_priority_until: '10:00',
};

describe('LabPage', () => {
  let http: HttpTestingController;
  let sse: FakeSseClient;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    sse = new FakeSseClient();
    await TestBed.configureTestingModule({
      imports: [LabPage],
      providers: [
        provideRouter([]),
        provideQmsApi({ baseUrl: '/api/v1' }),
        provideHttpClient(withInterceptors([staffHeadersInterceptor])),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(STAFF_TRANSLATIONS),
        provideTranslations(LAB_TRANSLATIONS),
        provideFakeSse(sse),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(StaffSession).set({
      access_token: 'tok-lab',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    TestBed.inject(StaffContext).set({
      actingUser: 'mlt1',
      actingLocation: 'LAB-C2',
      stationIds: ['LAB-01'],
      roles: ['LAB'],
    });
  });

  afterEach(() => http.verify());

  async function open() {
    const fixture = TestBed.createComponent(LabPage);
    await fixture.whenStable();
    http.expectOne('/api/v1/staff/stations/LAB-01/queue').flush(queue);
    await settle(fixture);
    http.expectOne('/api/v1/staff/lab/stations/LAB-01/board').flush(board);
    await settle(fixture);
    return fixture;
  }

  it('shows Menunggu / Dipanggil / Diambil / Keputusan sedia with test names, and the nav tile', async () => {
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    const headings = [...host.querySelectorAll('.col h2')].map((h) => h.textContent?.trim() ?? '');
    expect(headings[0]).toContain('Menunggu');
    expect(headings[1]).toContain('Dipanggil');
    expect(headings[2]).toContain('Diambil');
    expect(headings[3]).toContain('Keputusan sedia');

    const waiting = host.querySelector('[data-col="WAITING"] [data-ticket="A0201"]');
    expect(waiting?.querySelector('[data-testid="tests"]')?.textContent).toContain('Gula darah berpuasa, Profil lipid');
    expect(waiting?.querySelector('[data-testid="fasting"]')?.textContent).toContain('Berpuasa · keutamaan hingga 10:00');
    expect(waiting?.textContent).toContain('Klinik tunggu keputusan');
    expect(host.querySelector('[data-col="WAITING"] [data-ticket="A0202"] [data-testid="fasting"]')).toBeNull();
    expect(host.querySelector('[data-col="CALLED"] [data-ticket="A0199"]')?.textContent).toContain('Segera');
    expect(host.querySelector('[data-col="COLLECTED"] [data-ticket="A0190"]')?.textContent).toContain('Fungsi buah pinggang');
    expect(host.querySelector('[data-col="RESULT_READY"] [data-ticket="A0185"]')?.textContent).toContain('Fungsi hati');

    // the acting counter is selected and its patient's tests are listed (names only)
    expect(host.querySelector('.counter[aria-pressed="true"]')?.textContent).toContain('Counter 2');
    expect(host.querySelector('[data-testid="current-tests"]')?.textContent).toContain('HbA1c');
    expect(host.querySelector('[data-testid="nav-lab"]')?.textContent).toContain('Makmal');
    expect(sse.last.url).toBe('/api/v1/staff/stations/LAB-01/stream');
    fixture.destroy();
  });

  it('"Sampel diambil" posts API-S28 for the patient at the counter and refreshes', async () => {
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    const button = host.querySelector<HTMLButtonElement>('[data-action="collected"]');
    expect(button?.disabled).toBe(false);
    expect(button?.textContent).toContain('Sampel diambil');
    button?.click();
    const req = http.expectOne('/api/v1/staff/lab/entries/l-3/collected');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-lab');
    req.flush({ entry: { ...queue.entries[2], status: 'DONE' }, lab: board.called[0].lab });
    await settle(fixture);
    expect(host.querySelector('[data-col="CALLED"] [data-ticket="A0199"]')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 300));
    http.expectOne('/api/v1/staff/stations/LAB-01/queue').flush({ ...queue, entries: queue.entries.slice(0, 2) });
    await settle(fixture);
    http.expectOne('/api/v1/staff/lab/stations/LAB-01/board').flush(board);
    await settle(fixture);
    fixture.destroy();
  });

  it('call-next calls the next patient to the selected counter', async () => {
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelectorAll<HTMLButtonElement>('.counter')[3].click(); // LAB-C4, free
    await settle(fixture);
    const call = host.querySelector<HTMLButtonElement>('[data-action="call-next"]');
    expect(call?.disabled).toBe(false);
    call?.click();
    const req = http.expectOne('/api/v1/staff/service-points/LAB-C4/call-next');
    expect(req.request.method).toBe('POST');
    req.flush({ entry: { ...queue.entries[0], status: 'CALLED', service_point: { id: 'LAB-C4', label: 'Counter 4' } } });
    await settle(fixture);
    expect(host.querySelector('[data-col="CALLED"] [data-ticket="A0201"]')).not.toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 300));
    http.expectOne('/api/v1/staff/stations/LAB-01/queue').flush(queue);
    await settle(fixture);
    http.expectOne('/api/v1/staff/lab/stations/LAB-01/board').flush(board);
    await settle(fixture);
    fixture.destroy();
  });

  it('reloads the board on EV-19 lab.stage_changed', async () => {
    const fixture = await open();
    sse.last.emit({ type: 'lab.stage_changed', data: { station_id: 'LAB-01', stage: 'RESULT_READY', ticket: 'A0190' } });
    await new Promise((resolve) => setTimeout(resolve, 300));
    http.expectOne('/api/v1/staff/lab/stations/LAB-01/board').flush({ ...board, collected: [], result_ready: [...board.result_ready, board.collected[0]] });
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-col="RESULT_READY"] [data-ticket="A0190"]')).not.toBeNull();
    expect(host.querySelector('[data-col="COLLECTED"] [data-ticket="A0190"]')).toBeNull();
    fixture.destroy();
  });
});

describe('StaffContext.hasLab', () => {
  beforeEach(() => sessionStorage.clear());

  it('is true for role LAB or a token with the lab station, false for a clinic-only user', () => {
    const ctx = TestBed.inject(StaffContext);
    ctx.set({ actingUser: 'a', actingLocation: '', stationIds: [], roles: ['LAB'] });
    expect(ctx.hasLab()).toBe(true);
    ctx.set({ actingUser: 'b', actingLocation: '', stationIds: ['LAB-01'], roles: ['COUNTER'] });
    expect(ctx.hasLab()).toBe(true);
    ctx.set({ actingUser: 'c', actingLocation: '', stationIds: ['CLN-ORT'], roles: ['CLINIC'] });
    expect(ctx.hasLab()).toBe(false);
  });
});
