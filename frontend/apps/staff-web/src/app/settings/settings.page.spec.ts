import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfigSnapshot, provideQmsApi, StaffRole, StaffSession } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { SettingsPage } from './settings.page';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const CONFIG_URL = '/api/v1/admin/config';

const series = (code: string, n: number, counters: string, sort: number) => ({
  code,
  location_code: 'REG-MAIN',
  name_bm: `Pangkal ${n}`,
  name_en: `Series ${n}`,
  counters_bm: `Kaunter ${counters}`,
  counters_en: `Counters ${counters}`,
  digits: 4,
  ordering: 'WEIGHTED' as const,
  active: true,
  sort_order: sort,
  service_points: [] as string[],
});

const config: ConfigSnapshot = {
  facility: { code: 'HSI', name: 'Hospital Sultan Ismail', ticket_scope: 'FACILITY', default_location: 'REG-MAIN' },
  locations: [{ code: 'REG-MAIN', name_bm: 'Pendaftaran utama', name_en: 'Main registration', own_numbering: false, active: true }],
  series: [
    { ...series('A', 1, '1–4', 1), service_points: ['REG-C1', 'REG-C2', 'REG-C3', 'REG-C4'] },
    { ...series('B', 2, '5–7', 2), service_points: ['REG-C5', 'REG-C6', 'REG-C7'] },
    { ...series('C', 3, '8–10', 3), service_points: ['REG-C8', 'REG-C9', 'REG-C10'] },
  ],
  series_rules: [
    { id: 'r-1', location_code: 'REG-MAIN', kind: 'CATEGORY', series_code: 'C', values: ['ELDERLY', 'OKU', 'PENSIONER', 'BLOOD_DONOR'], rank: 1, active: true, note: 'Priority groups' },
    { id: 'r-3', location_code: 'REG-MAIN', kind: 'REDIRECT', series_code: null, values: ['DENTAL'], rank: 3, message_bm: 'Daftar di kaunter pergigian', message_en: 'Register at the dental counter', active: true },
    { id: 'r-2', location_code: 'REG-MAIN', kind: 'DEPARTMENT', series_code: 'B', values: ['CLN-MED'], rank: 2, active: true },
  ],
  priority_categories: [
    { code: 'STANDARD', weight: 1, citizen_only: false, declarable: false, requires_proof: false, rank: 1, label_bm: 'Standard', label_en: 'Standard', active: true },
    { code: 'ELDERLY', weight: 1.5, min_age: 60, citizen_only: true, declarable: false, requires_proof: false, rank: 2, label_bm: 'Warga emas', label_en: 'Elderly', active: true },
    { code: 'BLOOD_DONOR', weight: 1, citizen_only: false, declarable: true, requires_proof: true, rank: 5, label_bm: 'Penderma darah', label_en: 'Blood donor', active: true },
  ],
  stations: [
    {
      id: 'REG-01', name_bm: 'Pendaftaran', name_en: 'Registration', type: 'REGISTRATION', location_code: 'REG-MAIN', status: 'OPEN',
      service_points: [
        { id: 'REG-C8', label: 'Kaunter 8', kind: 'COUNTER', status: 'OPEN', series: ['C'], implicit_serve_start: true, sort_order: 8 },
      ],
    },
  ],
  rules: [
    { id: 'j-1', type: 'FIRST', config: { station: 'REG-01' }, priority: 1, active: true, note: 'Registration first' },
  ],
};

describe('SettingsPage', () => {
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
    TestBed.inject(StaffSession).set({
      access_token: 'tok-admin',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    TestBed.inject(StaffContext).set({ actingUser: 'admin1', actingLocation: '', stationIds: [], roles });
    const fixture = TestBed.createComponent(SettingsPage);
    await fixture.whenStable();
    const req = http.expectOne(CONFIG_URL);
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-admin');
    req.flush(config);
    await settle(fixture);
    return fixture;
  }

  afterEach(() => http.verify());

  function host(fixture: { nativeElement: unknown }): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function openTab(fixture: Awaited<ReturnType<typeof setup>>, tab: string) {
    host(fixture).querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)?.click();
    await settle(fixture);
  }

  it('loads the config and renders series A/B/C and the rules in rank order', async () => {
    const fixture = await setup(['ADMIN']);
    const el = host(fixture);
    expect([...el.querySelectorAll('tr[data-series]')].map((r) => r.getAttribute('data-series'))).toEqual(['A', 'B', 'C']);
    expect(el.querySelector('tr[data-series="C"]')?.textContent).toContain('REG-C8, REG-C9, REG-C10');
    expect(el.querySelector<HTMLInputElement>('tr[data-series="B"] input[name="name_bm"]')?.value).toBe('Pangkal 2');

    await openTab(fixture, 'rules');
    expect([...el.querySelectorAll('tr[data-rule]')].map((r) => r.getAttribute('data-kind'))).toEqual([
      'CATEGORY',
      'DEPARTMENT',
      'REDIRECT',
    ]);
    expect(el.querySelector('tr[data-rule="r-1"]')?.textContent).toContain('BLOOD_DONOR');
    // REDIRECT has no series select but a message
    expect(el.querySelector('tr[data-rule="r-3"] select[name="series_code"]')).toBeNull();
    expect(el.querySelector<HTMLInputElement>('tr[data-rule="r-3"] input[name="message_bm"]')?.value).toBe('Daftar di kaunter pergigian');

    await openTab(fixture, 'locations');
    expect(el.querySelector('[data-testid="first-rule"]')?.textContent).toContain('Kaunter pendaftaran dahulu');
    // the geofence section (API-A24) loads its own data
    http.expectOne('/api/v1/admin/facility/geofence').flush({
      facility: 'HSI', enabled: false, latitude: 1.5338, longitude: 103.7928, radius_m: 300,
      default_radius_m: 300, max_accuracy_m: 150, min_radius_m: 50, max_radius_m: 2000,
    });
    await settle(fixture);
    fixture.destroy();
  });

  it('saves a series row with PUT /admin/ticket-series/B, toasts "Disimpan" and reloads', async () => {
    const fixture = await setup(['ADMIN']);
    const el = host(fixture);
    const digits = el.querySelector<HTMLInputElement>('tr[data-series="B"] input[name="digits"]') as HTMLInputElement;
    expect(digits.disabled).toBe(false);
    digits.value = '5';
    digits.dispatchEvent(new Event('input'));
    el.querySelector<HTMLButtonElement>('tr[data-series="B"] [data-action="save"]')?.click();
    await settle(fixture);

    const req = http.expectOne('/api/v1/admin/ticket-series/B');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toMatchObject({ location_code: 'REG-MAIN', digits: 5, name_bm: 'Pangkal 2', ordering: 'WEIGHTED' });
    expect(req.request.body.code).toBeUndefined();
    req.flush({ ...config.series[1], digits: 5 });
    await settle(fixture);

    expect(TestBed.inject(ToastService).message()).toBe('Disimpan');
    http.expectOne(CONFIG_URL).flush(config);
    await settle(fixture);
    fixture.destroy();
  });

  it('shows the API problem detail when a save is refused (403)', async () => {
    const fixture = await setup(['ADMIN']);
    const el = host(fixture);
    el.querySelector<HTMLButtonElement>('tr[data-series="A"] [data-action="save"]')?.click();
    await settle(fixture);
    http.expectOne('/api/v1/admin/ticket-series/A').flush(
      { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN', detail: 'Changing settings needs the ADMIN role' },
      { status: 403, statusText: 'Forbidden' },
    );
    await settle(fixture);
    expect(el.querySelector('[data-testid="settings-error"]')?.textContent).toContain('Changing settings needs the ADMIN role');
    expect(TestBed.inject(ToastService).message()).toBeNull();
    fixture.destroy();
  });

  it('is read-only for MANAGEMENT', async () => {
    const fixture = await setup(['MANAGEMENT']);
    const el = host(fixture);
    expect(el.querySelector('[data-testid="read-only"]')?.textContent).toContain('Hanya ADMIN boleh mengubah');
    const inputs = [...el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('tr[data-series] input, tr[data-series] select')];
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((i) => i.disabled)).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('tr[data-series="B"] [data-action="save"]')?.disabled).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('[data-action="add-series"]')?.disabled).toBe(true);

    await openTab(fixture, 'counters');
    const boxes = [...el.querySelectorAll<HTMLInputElement>('tr[data-sp="REG-C8"] input')];
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.every((i) => i.disabled)).toBe(true);
    fixture.destroy();
  });

  it('previews the series for a category + department and renders "Pangkal 3"', async () => {
    const fixture = await setup(['ADMIN']);
    const el = host(fixture);
    await openTab(fixture, 'preview');

    const category = el.querySelector('select[name="category"]') as HTMLSelectElement;
    category.value = 'ELDERLY';
    category.dispatchEvent(new Event('change'));
    const department = el.querySelector('input[name="department"]') as HTMLInputElement;
    department.value = 'CLN-MED';
    department.dispatchEvent(new Event('input'));
    el.querySelector<HTMLButtonElement>('[data-action="preview"]')?.click();
    await settle(fixture);

    const req = http.expectOne('/api/v1/admin/ticket-series/preview');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ location_code: 'REG-MAIN', category: 'ELDERLY', department: 'CLN-MED' });
    req.flush({
      location_code: 'REG-MAIN',
      category: 'ELDERLY',
      series: { code: 'C', name_ms: 'Pangkal 3', name_en: 'Series 3', counters_ms: 'Kaunter 8–10', counters_en: 'Counters 8–10' },
      rule: { id: 'r-1', kind: 'CATEGORY', rank: 1, note: 'Priority groups' },
    });
    await settle(fixture);

    const result = el.querySelector('[data-testid="preview-result"]')?.textContent ?? '';
    expect(result).toContain('Pangkal 3');
    expect(result).toContain('Kaunter 8–10');
    expect(result).toContain('Warga emas');
    expect(result).toContain('Kategori');
    expect(result).toContain('Priority groups');
    fixture.destroy();
  });

  it('"Peraturan giliran": switches on automatic no-show and the late rule with PUT /admin/stations/REG-01', async () => {
    const fixture = await setup(['ADMIN']);
    const el = host(fixture);
    await openTab(fixture, 'queue_rules');
    const row = () => el.querySelector('tr[data-station="REG-01"]') as HTMLElement;
    expect(row().textContent).toContain('Tidak aktif');
    const afterCalls = () => row().querySelector<HTMLInputElement>('input[name="after_calls"]') as HTMLInputElement;
    await settle(fixture);
    expect(afterCalls().disabled).toBe(true);

    row().querySelector<HTMLInputElement>('input[name="auto_no_show"]')?.click();
    await settle(fixture);
    expect(afterCalls().disabled).toBe(false);
    afterCalls().value = '1';
    afterCalls().dispatchEvent(new Event('input'));
    const late = row().querySelector<HTMLInputElement>('input[name="late_min"]') as HTMLInputElement;
    late.value = '15';
    late.dispatchEvent(new Event('input'));
    row().querySelector<HTMLButtonElement>('[data-action="save"]')?.click();
    await settle(fixture);

    const req = http.expectOne('/api/v1/admin/stations/REG-01');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ auto_no_show_enabled: true, auto_no_show_after_calls: 1, auto_requeue_once: true, late_arrival_min: 15 });
    req.flush({ ...config.stations[0], auto_no_show_enabled: true, auto_no_show_after_calls: 1, late_arrival_min: 15 });
    await settle(fixture);
    expect(TestBed.inject(ToastService).message()).toBe('Disimpan');
    http.expectOne(CONFIG_URL).flush(config);
    await settle(fixture);
    fixture.destroy();
  });
});
