import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideQmsApi, StaffSession } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { WaitProfile } from '../management/management.api';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { klIsoDow, WaitProfilePage, waitScale } from './wait-profile.page';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const config = {
  facility: {},
  locations: [],
  series: [],
  series_rules: [],
  priority_categories: [],
  rules: [],
  stations: [
    { id: 'CLN-ORT', name_bm: 'Klinik Ortopedik', name_en: 'Orthopaedic clinic', type: 'CLINIC', status: 'OPEN' },
    { id: 'PHM-OP', name_bm: 'Farmasi', name_en: 'Pharmacy', type: 'PHARMACY', status: 'OPEN' },
  ],
};

const row = (hour: number, median: number | null, p80: number | null) => ({
  station_id: 'CLN-ORT',
  dow: 1,
  hour,
  samples: 20,
  days: 4,
  service_median_min: 8,
  service_p80_min: 10,
  wait_samples: median == null ? 0 : 20,
  wait_median_min: median,
  wait_p80_min: p80,
  throughput_per_hour: 5,
  open_points: 2,
});

const profile: WaitProfile = {
  window_from: '2026-10-16',
  window_to: '2026-12-11',
  built_at: '2026-12-10T18:15:00Z',
  history_weeks: 8,
  rows: [row(8, 30, 45), row(9, 42.5, 60), row(10, null, null)],
};

describe('waitScale / klIsoDow', () => {
  it('picks a readable gridline step', () => {
    expect(waitScale(45)).toEqual({ top: 50, step: 10 });
    expect(waitScale(12)).toEqual({ top: 15, step: 5 });
    expect(waitScale(140)).toEqual({ top: 150, step: 30 });
  });

  it('gives the ISO weekday in Malaysian time', () => {
    expect(klIsoDow(new Date('2026-12-06T17:00:00Z'))).toBe(1); // Monday 01:00 in KL, still Sunday in UTC
    expect(klIsoDow(new Date('2026-12-13T03:00:00Z'))).toBe(7);
  });
});

describe('WaitProfilePage', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [WaitProfilePage],
      providers: [
        provideRouter([]),
        provideQmsApi({ baseUrl: '/api/v1' }),
        provideHttpClient(withInterceptors([staffHeadersInterceptor])),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(STAFF_TRANSLATIONS),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(I18nService).setLang('ms');
    TestBed.inject(StaffSession).set({ access_token: 'tok-1', expires_at: new Date(Date.now() + 3600_000).toISOString() });
  });

  afterEach(() => http.verify());

  async function open(roles: ('ADMIN' | 'MANAGEMENT')[] = ['MANAGEMENT']) {
    TestBed.inject(StaffContext).set({ actingUser: 'mgr1', actingLocation: '', stationIds: [], roles });
    const fixture = TestBed.createComponent(WaitProfilePage);
    await settle(fixture);
    http.expectOne('/api/v1/admin/config').flush(config);
    await settle(fixture);
    const req = http.expectOne((r) => r.url === '/api/v1/admin/wait-profile');
    expect(req.request.params.get('station')).toBe('CLN-ORT');
    expect(req.request.params.get('dow')).toBe(String(klIsoDow(new Date())));
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
    req.flush(profile);
    await settle(fixture);
    fixture.detectChanges();
    return fixture;
  }

  it('draws the median wait by hour with the P80 tick and a table view', async () => {
    const fixture = await open();
    const el = fixture.nativeElement as HTMLElement;
    // pharmacy is not offered (prepared, not queued)
    expect([...el.querySelectorAll('[data-testid="station"] option')].map((o) => (o as HTMLOptionElement).value)).toEqual(['CLN-ORT']);
    expect(el.querySelector('[data-testid="window"]')?.textContent).toContain('2026-10-16');
    expect(el.querySelector('[data-testid="window"]')?.textContent).toContain('8 minggu');

    const bars = [...el.querySelectorAll('.wp-chart__bar')];
    // the clinic day 07..18 is always shown
    expect(bars.map((b) => b.getAttribute('data-hour'))).toEqual(['7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18']);
    const nine = el.querySelector('.wp-chart__bar[data-hour="9"]') as SVGGElement;
    expect(nine.querySelector('.wp-chart__median')).not.toBeNull();
    expect(nine.querySelector('.wp-chart__p80')).not.toBeNull();
    expect(nine.querySelector('title')?.textContent).toBe('09:00: median 42.5 min, P80 60 min, 20 pesakit');
    expect(el.querySelector('.wp-chart__bar[data-hour="10"] .wp-chart__median')).toBeNull();
    expect(el.querySelector('.wp-chart__bar[data-hour="10"] title')?.textContent).toBe('10:00: tiada data');
    // the taller median reaches higher (smaller y)
    const h8 = el.querySelector('.wp-chart__bar[data-hour="8"] .wp-chart__median')?.getAttribute('d') ?? '';
    const h9 = nine.querySelector('.wp-chart__median')?.getAttribute('d') ?? '';
    expect(h9).not.toBe(h8);

    const rows = el.querySelectorAll('[data-testid="hour-table"] tbody tr');
    expect(rows.length).toBe(3);
    expect(rows[1].textContent).toContain('42.5');
    // no rebuild for MANAGEMENT
    expect(el.querySelector('[data-testid="rebuild"]')).toBeNull();
    fixture.destroy();
  });

  it('reloads for another weekday', async () => {
    const fixture = await open();
    const el = fixture.nativeElement as HTMLElement;
    const select = el.querySelector('[data-testid="dow"]') as HTMLSelectElement;
    select.value = '3';
    select.dispatchEvent(new Event('change'));
    (el.querySelector('[data-testid="apply"]') as HTMLButtonElement).click();
    await settle(fixture);
    const req = http.expectOne((r) => r.url === '/api/v1/admin/wait-profile');
    expect(req.request.params.get('dow')).toBe('3');
    req.flush({ ...profile, rows: [] });
    await settle(fixture);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="empty"]')?.textContent).toContain('Tiada sejarah menunggu');
    fixture.destroy();
  });

  it('lets ADMIN rebuild the profile and reloads it', async () => {
    const fixture = await open(['ADMIN']);
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="rebuild"]') as HTMLButtonElement).click();
    await settle(fixture);
    const req = http.expectOne('/api/v1/admin/wait-profile/rebuild');
    expect(req.request.method).toBe('POST');
    req.flush({ window_from: '2026-10-16', window_to: '2026-12-11', history_weeks: 8, stations: 3, rows: 120, built_at: '2026-12-11T04:00:00Z' });
    await settle(fixture);
    http.expectOne((r) => r.url === '/api/v1/admin/wait-profile').flush(profile);
    await settle(fixture);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="rebuild-done"]')?.textContent).toContain('120 baris, 3 stesen');
    fixture.destroy();
  });
});
