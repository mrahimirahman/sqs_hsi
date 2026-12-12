import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfigSnapshot, provideQmsApi, StaffRole, StaffSession } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { CapacityAlerts, CapacityThreshold } from '../management/management.api';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { parseThreshold } from './capacity-alerts-tab.component';
import { SettingsPage } from './settings.page';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const CONFIG_URL = '/api/v1/admin/config';
const THRESHOLDS_URL = '/api/v1/admin/capacity-alerts/thresholds';
const ALERTS_URL = '/api/v1/admin/capacity-alerts';

const config: ConfigSnapshot = {
  facility: { code: 'HSI', name: 'Hospital Sultan Ismail', ticket_scope: 'FACILITY' },
  locations: [],
  series: [],
  series_rules: [],
  priority_categories: [],
  stations: [],
  rules: [],
};

const ort = { id: 'CLN-ORT', name_bm: 'Klinik Ortopedik', name_en: 'Orthopaedic clinic', type: 'CLINIC' };
const eye = { id: 'CLN-EYE', name_bm: 'Klinik Mata', name_en: 'Eye clinic', type: 'CLINIC' };

const thresholds: CapacityThreshold[] = [
  { station: ort, wait_alert_minutes: 45, waiting: 12, longest_wait_min: 52, active_kinds: ['WAIT'] },
  { station: eye, waiting: 3, longest_wait_min: 8, active_kinds: [] },
];

const alerts: CapacityAlerts = {
  active: [{ id: 1, station: ort, kind: 'WAIT', value: 47, peak_value: 52, threshold: 45, raised_at: '2026-12-11T02:14:00Z', active: true }],
  history: [
    { id: 1, station: ort, kind: 'WAIT', value: 47, peak_value: 52, threshold: 45, raised_at: '2026-12-11T02:14:00Z', active: true },
    { id: 0, station: eye, kind: 'QUEUE_LENGTH', value: 30, peak_value: 33, threshold: 30, raised_at: '2026-12-10T02:00:00Z',
      cleared_at: '2026-12-10T03:00:00Z', cleared_value: 20, active: false },
  ],
  from: '2026-12-04T00:00:00Z',
  to: '2026-12-11T05:00:00Z',
};

describe('Settings tab "Amaran kapasiti"', () => {
  let http: HttpTestingController;

  async function setup(roles: StaffRole[]) {
    sessionStorage.clear();
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SettingsPage],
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
    TestBed.inject(StaffSession).set({ access_token: 'tok-admin', expires_at: new Date(Date.now() + 3600_000).toISOString() });
    TestBed.inject(StaffContext).set({ actingUser: 'admin1', actingLocation: '', stationIds: [], roles });
    const fixture = TestBed.createComponent(SettingsPage);
    await fixture.whenStable();
    http.expectOne(CONFIG_URL).flush(config);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const tab = el.querySelector<HTMLButtonElement>('[data-tab="capacity"]');
    expect(tab?.textContent).toContain('Amaran kapasiti');
    tab?.click();
    await settle(fixture);
    http.expectOne(THRESHOLDS_URL).flush(thresholds);
    http.expectOne((r) => r.url === ALERTS_URL).flush(alerts);
    await settle(fixture);
    return { fixture, el };
  }

  afterEach(() => http.verify());

  it('lists the thresholds per station with the current load, the active alerts and the history', async () => {
    const { fixture, el } = await setup(['ADMIN']);
    const ortRow = el.querySelector('[data-testid="capacity-thresholds"] tr[data-station="CLN-ORT"]');
    expect(ortRow?.querySelector<HTMLInputElement>('input[data-field="wait"]')?.value).toBe('45');
    expect(ortRow?.querySelector<HTMLInputElement>('input[data-field="queue"]')?.value).toBe('');
    expect(ortRow?.textContent).toContain('12 menunggu · paling lama 52 min');
    expect(ortRow?.querySelector('[data-testid="capacity-state-on"]')).toBeTruthy();
    expect(el.querySelector('tr[data-station="CLN-EYE"]')?.textContent).toContain('Mati');
    expect(el.querySelectorAll('[data-testid="capacity-active"] tr[data-alert]')).toHaveLength(1);
    expect(el.querySelectorAll('[data-testid="capacity-history"] tr[data-alert]')).toHaveLength(2);
    expect(el.querySelector('[data-testid="capacity-active"]')?.textContent).toContain('47 / 45 min');
    fixture.destroy();
  });

  it('saves a station threshold (empty = off) and reloads', async () => {
    const { fixture, el } = await setup(['ADMIN']);
    const row = el.querySelector('tr[data-station="CLN-EYE"]') as HTMLElement;
    const wait = row.querySelector<HTMLInputElement>('input[data-field="wait"]') as HTMLInputElement;
    wait.value = '30';
    wait.dispatchEvent(new Event('input'));
    await settle(fixture);
    row.querySelector<HTMLButtonElement>('[data-action="save"]')?.click();
    await settle(fixture);
    const put = http.expectOne('/api/v1/admin/capacity-alerts/thresholds/CLN-EYE');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ wait_alert_minutes: 30, queue_length_alert: null });
    put.flush({ ...thresholds[1], wait_alert_minutes: 30 });
    await settle(fixture);
    http.expectOne(CONFIG_URL).flush(config);
    await settle(fixture);
    http.expectOne(THRESHOLDS_URL).flush(thresholds);
    http.expectOne((r) => r.url === ALERTS_URL).flush(alerts);
    await settle(fixture);
    fixture.destroy();
  });

  it('refuses a non-numeric threshold without calling the API', async () => {
    const { fixture, el } = await setup(['ADMIN']);
    const row = el.querySelector('tr[data-station="CLN-EYE"]') as HTMLElement;
    const queue = row.querySelector<HTMLInputElement>('input[data-field="queue"]') as HTMLInputElement;
    queue.value = 'abc';
    queue.dispatchEvent(new Event('input'));
    await settle(fixture);
    row.querySelector<HTMLButtonElement>('[data-action="save"]')?.click();
    await settle(fixture);
    expect(el.querySelector('[data-testid="settings-error"]')?.textContent).toContain('nombor bulat');
    fixture.destroy();
  });

  it('is read-only for MANAGEMENT', async () => {
    const { fixture, el } = await setup(['MANAGEMENT']);
    expect(el.querySelector<HTMLInputElement>('tr[data-station="CLN-ORT"] input[data-field="wait"]')?.disabled).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('tr[data-station="CLN-ORT"] [data-action="save"]')?.disabled).toBe(true);
    fixture.destroy();
  });

  it('parses thresholds: empty is off, whole numbers from 1, anything else invalid', () => {
    expect(parseThreshold('')).toBeNull();
    expect(parseThreshold(' 45 ')).toBe(45);
    expect(parseThreshold('0')).toBeUndefined();
    expect(parseThreshold('4.5')).toBeUndefined();
    expect(parseThreshold('-3')).toBeUndefined();
  });
});
