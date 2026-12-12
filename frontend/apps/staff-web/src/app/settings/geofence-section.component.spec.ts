import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfigSnapshot, GeofenceConfig, provideQmsApi, StaffRole, StaffSession } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { parseGeofence } from './geofence-section.component';
import { SettingsPage } from './settings.page';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const CONFIG_URL = '/api/v1/admin/config';
const GEOFENCE_URL = '/api/v1/admin/facility/geofence';

const config: ConfigSnapshot = {
  facility: { code: 'HSI', name: 'Hospital Sultan Ismail', ticket_scope: 'FACILITY' },
  locations: [],
  series: [],
  series_rules: [],
  priority_categories: [],
  stations: [],
  rules: [],
};

const geofence: GeofenceConfig = {
  facility: 'HSI',
  enabled: false,
  latitude: 1.5338,
  longitude: 103.7928,
  radius_m: 300,
  default_radius_m: 300,
  max_accuracy_m: 150,
  min_radius_m: 50,
  max_radius_m: 2000,
};

describe('Settings "Lokasi & aliran": check-in by location (API-A24)', () => {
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
    el.querySelector<HTMLButtonElement>('[data-tab="locations"]')?.click();
    await settle(fixture);
    const get = http.expectOne(GEOFENCE_URL);
    expect(get.request.headers.get('Authorization')).toBe('Bearer tok-admin');
    get.flush(geofence);
    await settle(fixture);
    return { fixture, el };
  }

  afterEach(() => http.verify());

  function field(el: HTMLElement, name: string): HTMLInputElement {
    return el.querySelector<HTMLInputElement>(`[data-testid="geofence"] [data-field="${name}"]`) as HTMLInputElement;
  }

  it('shows the centre, the radius and the switch (off by default)', async () => {
    const { fixture, el } = await setup(['ADMIN']);
    const section = el.querySelector('[data-testid="geofence"]');
    expect(section?.textContent).toContain('Daftar masuk melalui lokasi (telefon)');
    expect(section?.textContent).toContain('anggaran');
    expect(field(el, 'latitude').value).toBe('1.5338');
    expect(field(el, 'longitude').value).toBe('103.7928');
    expect(field(el, 'radius').value).toBe('300');
    expect(field(el, 'enabled').checked).toBe(false);
    fixture.destroy();
  });

  it('switches it on with PUT and reloads', async () => {
    const { fixture, el } = await setup(['ADMIN']);
    const radius = field(el, 'radius');
    radius.value = '250';
    radius.dispatchEvent(new Event('input'));
    field(el, 'enabled').click();
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-action="save-geofence"]')?.click();
    await settle(fixture);

    const put = http.expectOne(GEOFENCE_URL);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ enabled: true, latitude: 1.5338, longitude: 103.7928, radius_m: 250 });
    put.flush({ ...geofence, enabled: true, radius_m: 250 });
    await settle(fixture);
    http.expectOne(CONFIG_URL).flush(config);
    await settle(fixture);
    http.expectOne(GEOFENCE_URL).flush({ ...geofence, enabled: true, radius_m: 250 });
    await settle(fixture);
    expect(field(el, 'enabled').checked).toBe(true);
    fixture.destroy();
  });

  it('refuses an out-of-range radius without calling the API', async () => {
    const { fixture, el } = await setup(['ADMIN']);
    const radius = field(el, 'radius');
    radius.value = '10';
    radius.dispatchEvent(new Event('input'));
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-action="save-geofence"]')?.click();
    await settle(fixture);
    expect(el.querySelector('[data-testid="settings-error"]')?.textContent).toContain('jejari');
    fixture.destroy();
  });

  it('is read-only for MANAGEMENT', async () => {
    const { fixture, el } = await setup(['MANAGEMENT']);
    expect(field(el, 'latitude').disabled).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('[data-action="save-geofence"]')?.disabled).toBe(true);
    fixture.destroy();
  });

  it('validates the draft', () => {
    const d = { enabled: true, latitude: '1.5338', longitude: '103.7928', radius: '300' };
    expect(parseGeofence(d, 50, 2000)).toEqual({ enabled: true, latitude: 1.5338, longitude: 103.7928, radius_m: 300 });
    expect(parseGeofence({ ...d, radius: '20' }, 50, 2000)).toBeNull();
    expect(parseGeofence({ ...d, radius: '300.5' }, 50, 2000)).toBeNull();
    expect(parseGeofence({ ...d, latitude: '95' }, 50, 2000)).toBeNull();
    expect(parseGeofence({ ...d, longitude: '' }, 50, 2000)).toBeNull();
    expect(parseGeofence({ ...d, latitude: '', longitude: '' }, 50, 2000)).toBeNull();
    expect(parseGeofence({ ...d, enabled: false, latitude: '', longitude: '' }, 50, 2000)).toEqual({ enabled: false, radius_m: 300 });
  });
});
