import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideQmsApi, StaffSession, StationQueueView } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { FakeSseClient, provideFakeSse } from '../testing/fake-sse';
import { CallPanelPage } from './call-panel.page';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const queue: StationQueueView = {
  station: { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC', status: 'OPEN', occupancy: 0.4, virtual_hold: false },
  counts: { waiting: 2, called: 0, done: 5, no_show: 0, priority: 1 },
  entries: [
    {
      entry_id: 'e-1',
      visit_id: 'v-1',
      ticket: 'C0001',
      series: 'C',
      status: 'WAITING',
      eligible: true,
      category: 'ELDERLY',
      call_count: 0,
      waiting_min: 12,
      appointment_at: '2026-12-06T01:00:00Z',
      patient: { name: 'Aminah binti Ali', age: 68, sex: 'F', mrn: 'HSI10255' },
      journey: [
        { seq: 1, station: { id: 'CLN-ORT', name: 'Klinik Ortopedik' }, status: 'ACTIVE' },
        { seq: 2, station: { id: 'PHM-OP', name: 'Farmasi' }, status: 'PLANNED' },
      ],
    },
    {
      entry_id: 'e-2',
      ticket: 'A0002',
      series: 'A',
      status: 'WAITING',
      eligible: false,
      reason: 'WAITING_FOR_PREVIOUS_STATION',
      category: 'STANDARD',
      call_count: 0,
      waiting_min: 3,
      patient: { name: 'Lim Wei', age: 41, sex: 'M', mrn: 'HSI20001' },
    },
  ],
  now_calling: [],
  updated_at: '2026-12-06T01:10:00Z',
};

describe('CallPanelPage', () => {
  let http: HttpTestingController;
  let sse: FakeSseClient;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    sse = new FakeSseClient();
    await TestBed.configureTestingModule({
      imports: [CallPanelPage],
      providers: [
        provideRouter([]),
        provideQmsApi({ baseUrl: '/api/v1' }),
        provideHttpClient(withInterceptors([staffHeadersInterceptor])),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(STAFF_TRANSLATIONS),
        provideFakeSse(sse),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(StaffSession).set({
      access_token: 'tok-1',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    TestBed.inject(StaffContext).set({
      actingUser: 'drsiti',
      actingLocation: 'ORT-R3',
      stationIds: ['CLN-ORT'],
      roles: ['CLINIC'],
    });
  });

  afterEach(() => http.verify());

  async function open() {
    const fixture = TestBed.createComponent(CallPanelPage);
    fixture.componentRef.setInput('stationId', 'CLN-ORT');
    fixture.componentRef.setInput('servicePointId', 'ORT-R3');
    await fixture.whenStable();
    const req = http.expectOne('/api/v1/staff/stations/CLN-ORT/queue');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
    expect(req.request.headers.get('X-Acting-Location')).toBe('ORT-R3');
    req.flush(queue);
    await settle(fixture);
    return fixture;
  }

  it('renders the grid, the counts and opens the staff stream with the JWT', async () => {
    const fixture = await open();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Klinik Ortopedik');
    expect(text).toContain('Total Record : 2');
    expect(text).toContain('Aminah binti Ali');
    expect(text).toContain('68 thn | F | HSI10255');
    expect(text).toContain('Menunggu stesen sebelumnya');
    expect(text).toContain('Tiada pesakit di ORT-R3');
    expect(sse.last.url).toBe('/api/v1/staff/stations/CLN-ORT/stream');
    expect(sse.last.headers()).toMatchObject({
      Authorization: 'Bearer tok-1',
      'X-Acting-User': 'drsiti',
      'X-Acting-Location': 'ORT-R3',
    });
    fixture.destroy();
  });

  it('shows the series chip from entry.series with the category label', async () => {
    const fixture = await open();
    const cells = [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="category"]')];
    expect(cells[0].querySelector('.cat__code')?.textContent?.trim()).toBe('C');
    expect(cells[0].textContent).toContain('Warga emas');
    expect(cells[1].querySelector('.cat__code')?.textContent?.trim()).toBe('A');
    expect(cells[1].textContent).toContain('Standard');
    // A CLINIC user cannot read the settings, so no config request and no series-only chip.
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="sp-series"]')).toBeNull();
    fixture.destroy();
  });

  it('shows "Pangkal C sahaja" for a registration counter that calls only series C (ADMIN)', async () => {
    TestBed.inject(StaffContext).set({ actingUser: 'admin1', actingLocation: 'REG-C8', stationIds: [], roles: ['ADMIN'] });
    const fixture = TestBed.createComponent(CallPanelPage);
    fixture.componentRef.setInput('stationId', 'REG-01');
    fixture.componentRef.setInput('servicePointId', 'REG-C8');
    await fixture.whenStable();
    http.expectOne('/api/v1/staff/stations/REG-01/queue').flush({ ...queue, station: { ...queue.station, id: 'REG-01' } });
    http.expectOne('/api/v1/admin/config').flush({
      facility: { code: 'HSI', ticket_scope: 'FACILITY' },
      locations: [],
      series: [],
      series_rules: [],
      priority_categories: [],
      rules: [],
      stations: [
        {
          id: 'REG-01', name_bm: 'Pendaftaran', name_en: 'Registration', type: 'REGISTRATION', status: 'OPEN',
          service_points: [{ id: 'REG-C8', label: 'Kaunter 8', kind: 'COUNTER', status: 'OPEN', series: ['C'], implicit_serve_start: true, sort_order: 8 }],
        },
      ],
    });
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="sp-series"]')?.textContent).toContain('Pangkal C sahaja');
    expect([...host.querySelectorAll('#cp-sps option')].map((o) => o.getAttribute('value'))).toContain('REG-C10');
    fixture.destroy();
  });

  it('call-next with nobody eligible (204) shows the empty toast', async () => {
    const fixture = await open();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-action="call-next"]',
    );
    expect(button?.disabled).toBe(false);
    button?.click();
    await settle(fixture);

    const req = http.expectOne('/api/v1/staff/service-points/ORT-R3/call-next');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.has('Idempotency-Key')).toBe(true);
    expect(req.request.headers.get('X-Acting-User')).toBe('drsiti');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle(fixture);

    expect(TestBed.inject(ToastService).message()).toBe('Tiada pesakit menunggu');
    fixture.destroy();
  });

  it('renders a 409 SERVICE_POINT_BUSY problem as a readable toast', async () => {
    const fixture = await open();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-action="call-next"]')
      ?.click();
    await settle(fixture);
    http.expectOne('/api/v1/staff/service-points/ORT-R3/call-next').flush(
      {
        type: 'about:blank',
        title: 'Conflict',
        status: 409,
        code: 'SERVICE_POINT_BUSY',
        detail: 'Finish or skip A0003 first',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle(fixture);
    expect(TestBed.inject(ToastService).message()).toBe('Selesaikan atau langkau A0003 dahulu');

    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Call next');
    fixture.destroy();
  });

  it('folds entry.called from the stream into Now serving and disables Call next', async () => {
    const fixture = await open();
    sse.last.setState('live');
    sse.last.emit({
      id: '41',
      type: 'entry.called',
      data: {
        entry_id: 'e-1',
        ticket: 'C0001',
        station_id: 'CLN-ORT',
        status: 'CALLED',
        call_count: 1,
        at: '2026-12-06T01:12:00Z',
        service_point: { id: 'ORT-R3', label: 'Room 3' },
      },
    });
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="current"]')?.textContent).toContain('C0001');
    expect(host.querySelector('[data-testid="current"]')?.textContent).toContain('Panggilan 1/3');
    expect(host.querySelector<HTMLButtonElement>('[data-action="call-next"]')?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('[data-action="done"]')?.disabled).toBe(false);
    expect(host.querySelector('[data-testid="counts"]')?.textContent).toContain('1');
    fixture.destroy();
  });

  it('EC-23: a called priority patient without a card is set to STANDARD; the number stays', async () => {
    const fixture = await open();
    sse.last.setState('live');
    sse.last.emit({
      id: '42',
      type: 'entry.called',
      data: { entry_id: 'e-1', ticket: 'C0001', station_id: 'CLN-ORT', status: 'CALLED', call_count: 1,
        at: '2026-12-06T01:12:00Z', service_point: { id: 'ORT-R3', label: 'Room 3' } },
    });
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    const button = host.querySelector<HTMLButtonElement>('[data-action="remove-category"]');
    expect(button?.textContent).toContain('Tiada kad / bukti');
    button?.click();
    await settle(fixture);
    const req = http.expectOne('/api/v1/staff/visits/v-1/category');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ category: 'STANDARD', reason: 'NO_CARD' });
    req.flush({ visit_id: 'v-1', ticket: 'C0001', series: 'C', category: 'STANDARD' });
    await settle(fixture);
    await new Promise((r) => setTimeout(r, 600));
    http.match('/api/v1/staff/stations/CLN-ORT/queue').forEach((r) => r.flush(queue));
    await settle(fixture);
    expect(host.querySelector('[data-action="remove-category"]')).toBeNull();
    fixture.destroy();
  });

  it('shows "Mod terhad" while the stream is down', async () => {
    const fixture = await open();
    sse.last.setState('polling');
    await settle(fixture);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="conn"]')?.textContent,
    ).toContain('Mod terhad');
    // pollWhileDown re-fetches the queue immediately when the stream goes down.
    http.expectOne('/api/v1/staff/stations/CLN-ORT/queue').flush(queue);
    fixture.destroy();
  });
});
