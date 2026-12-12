import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LocationCheckInStatus } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { PATIENT_TRANSLATIONS } from '../patient.translations';
import { GEO_OPTIONS, LocationCheckinComponent } from './location-checkin.component';

const STATUS_URL = '/api/v1/public/location-check-in/pa_tok';

const OPEN: LocationCheckInStatus = {
  enabled: true,
  eligible: true,
  already_checked_in: false,
  radius_m: 300,
  max_accuracy_m: 150,
  self_payment: false,
};

async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
}

type Outcome = { coords: { latitude: number; longitude: number; accuracy: number } } | { code: number };

describe('LocationCheckinComponent (API-P18)', () => {
  let http: HttpTestingController;
  let outcome: Outcome;
  const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>((ok, fail) => {
    if ('code' in outcome) fail?.({ code: outcome.code } as GeolocationPositionError);
    else ok(outcome as unknown as GeolocationPosition);
  });
  const watchPosition = vi.fn();

  beforeEach(async () => {
    getCurrentPosition.mockClear();
    watchPosition.mockClear();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition, clearWatch: vi.fn() },
    });
    await TestBed.configureTestingModule({
      imports: [LocationCheckinComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(PATIENT_TRANSLATIONS),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(I18nService).setLang('ms');
  });

  afterEach(() => http.verify());

  async function create(status: LocationCheckInStatus = OPEN) {
    const fixture = TestBed.createComponent(LocationCheckinComponent);
    fixture.componentRef.setInput('token', 'pa_tok');
    fixture.componentRef.setInput('locationCode', 'REG-MAIN');
    fixture.componentRef.setInput('posterCode', 'kod123');
    fixture.detectChanges();
    await settle(fixture);
    http.expectOne(STATUS_URL).flush(status);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  async function press(fixture: Awaited<ReturnType<typeof create>>['fixture']) {
    (fixture.nativeElement.querySelector('[data-testid="geo-submit"]') as HTMLButtonElement).click();
    await settle(fixture);
  }

  it('shows the consent text before asking and asks for nothing until the button is pressed', async () => {
    const { el } = await create();
    expect(el.querySelector('[data-testid="geo-consent"]')?.textContent).toContain(
      'Lokasi anda hanya digunakan sekali untuk mengesahkan anda berada di hospital dan tidak disimpan',
    );
    expect(el.querySelector('[data-testid="geo-submit"]')?.textContent).toContain(
      'Daftar masuk sekarang — anda di hospital',
    );
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('is hidden while the switch is off or the window is closed', async () => {
    const off = await create({ ...OPEN, enabled: false });
    expect(off.el.querySelector('[data-testid="geo-checkin"]')).toBeNull();
    const closed = await create({ ...OPEN, eligible: false });
    expect(closed.el.querySelector('[data-testid="geo-checkin"]')).toBeNull();
  });

  it('takes one high-accuracy fix, sends it once and opens the tracker', async () => {
    outcome = { coords: { latitude: 1.53402, longitude: 103.79291, accuracy: 18 } };
    const { fixture } = await create();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await press(fixture);

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(getCurrentPosition.mock.calls[0][2]).toEqual(GEO_OPTIONS);
    expect(GEO_OPTIONS.enableHighAccuracy).toBe(true);
    expect(watchPosition).not.toHaveBeenCalled();

    const post = http.expectOne(STATUS_URL);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({
      latitude: 1.53402,
      longitude: 103.79291,
      accuracy_m: 18,
      language: 'ms',
      declared_categories: [],
      location_code: 'REG-MAIN',
      poster_code: 'kod123',
    });
    post.flush(
      { payment: null, visit_id: 'v1', ticket: 'A012', tracker_token: 'pt_new' },
      { status: 201, statusText: 'Created' },
    );
    await settle(fixture);
    expect(navigate).toHaveBeenCalledWith('/t/pt_new');
  });

  it('goes to iPayment when the location collects the fee', async () => {
    outcome = { coords: { latitude: 1.534, longitude: 103.793, accuracy: 30 } };
    const { fixture } = await create({ ...OPEN, self_payment: true });
    const open = vi.spyOn(fixture.componentInstance, 'openPayment').mockImplementation(() => undefined);
    await press(fixture);
    http
      .expectOne(STATUS_URL)
      .flush({ payment: { intent_id: 'i1', state: 'PENDING', pay_url: 'https://pay.example/i1' } }, { status: 202, statusText: 'Accepted' });
    await settle(fixture);
    expect(open).toHaveBeenCalledWith('https://pay.example/i1');
  });

  it('says how far away the patient is when outside the geofence', async () => {
    outcome = { coords: { latitude: 1.5538, longitude: 103.7928, accuracy: 15 } };
    const { fixture, el } = await create();
    await press(fixture);
    http.expectOne(STATUS_URL).flush(
      { code: 'OUTSIDE_GEOFENCE', title: 'Forbidden', status: 403, distance_m: 2220, radius_m: 300 },
      { status: 403, statusText: 'Forbidden' },
    );
    await settle(fixture);
    expect(el.querySelector('[data-testid="geo-too-far"]')?.textContent).toContain('2.2 km');
    expect(el.querySelector('[data-testid="geo-submit"]')?.textContent).toContain('Cuba lagi');

    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect(el.querySelector('[data-testid="geo-too-far"]')?.textContent).toContain('You are about 2.2 km from the hospital');
  });

  it('shows metres for a near miss', async () => {
    outcome = { coords: { latitude: 1.537, longitude: 103.7928, accuracy: 15 } };
    const { fixture, el } = await create();
    await press(fixture);
    http.expectOne(STATUS_URL).flush(
      { code: 'OUTSIDE_GEOFENCE', title: 'Forbidden', status: 403, distance_m: 410, radius_m: 300 },
      { status: 403, statusText: 'Forbidden' },
    );
    await settle(fixture);
    expect(el.querySelector('[data-testid="geo-too-far"]')?.textContent).toContain('410 m');
  });

  it('does not send a vague fix and asks to retry or use the kiosk', async () => {
    outcome = { coords: { latitude: 1.534, longitude: 103.793, accuracy: 900 } };
    const { fixture, el } = await create();
    await press(fixture);
    http.expectNone((r) => r.method === 'POST');
    expect(el.querySelector('[data-testid="geo-low-accuracy"]')?.textContent).toContain('±900 m');
    expect(el.querySelector('[data-testid="geo-low-accuracy"]')?.textContent).toContain('kiosk');
  });

  it('falls back to the kiosk or counter when permission is denied', async () => {
    outcome = { code: 1 };
    const { fixture, el } = await create();
    await press(fixture);
    http.expectNone((r) => r.method === 'POST');
    expect(el.querySelector('[data-testid="geo-denied"]')?.textContent).toContain('Sila daftar di kiosk atau kaunter');
    expect(el.querySelector('[data-testid="geo-submit"]')).toBeNull();
  });

  it('offers a retry when the position is unavailable', async () => {
    outcome = { code: 3 };
    const { fixture, el } = await create();
    await press(fixture);
    expect(el.querySelector('[data-testid="geo-unavailable"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="geo-submit"]')?.textContent).toContain('Cuba lagi');
  });
});
