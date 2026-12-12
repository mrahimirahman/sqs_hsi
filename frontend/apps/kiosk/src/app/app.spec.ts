import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CheckInResponse, IdentifyResponse, provideQmsApi } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { App } from './app';
import { KioskFlow, trackerUrl } from './kiosk-flow.service';
import { KIOSK_TRANSLATIONS } from './kiosk.translations';

const identified: IdentifyResponse = {
  identify_ref: 'p-1',
  patient: { masked_name: 'Nur A***', mrn: 'HSI10255' },
  appointments_today: [
    {
      his_appt_id: 'A1',
      station: { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' },
      scheduled_at: '2026-12-06T02:00:00Z',
      status: 'BOOKED',
    },
  ],
  eligible: true,
  already_checked_in: false,
  priority_flags: [],
};

const checkedIn: CheckInResponse = {
  visit_id: '7d1a7a0e-0000-4000-8000-000000000001',
  ticket: 'A0001',
  journey: [
    {
      seq: 1,
      station: { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' },
      status: 'ACTIVE',
      hint: 'go_now',
      appointment_at: '2026-12-06T02:00:00Z',
    },
    { seq: 2, station: { id: 'PHM-OP', name: 'Farmasi', type: 'PHARMACY' }, status: 'PLANNED', hint: 'next' },
  ],
  tracker_token: 'tok-abc',
  tracker_url: 'http://localhost:4200/t/tok-abc',
};

/** Let promise chains resolve and the zoneless scheduler run change detection. */
async function settle(fixture?: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture?.whenStable();
}

describe('KioskFlow', () => {
  let flow: KioskFlow;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideQmsApi({ baseUrl: '/api/v1', deviceKey: 'dev-kiosk-1', deviceId: 'kiosk-1' }),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(KIOSK_TRANSLATIONS),
      ],
    });
    flow = TestBed.inject(KioskFlow);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('identifies by MRN with the device key and moves to the result step', async () => {
    flow.begin();
    expect(flow.step()).toBe('identify');
    const pending = flow.identify('hsi10255');
    const req = http.expectOne('/api/v1/device/kiosk/identify');
    expect(req.request.headers.get('X-Device-Key')).toBe('dev-kiosk-1');
    expect(req.request.body).toEqual({ mrn: 'HSI10255' });
    req.flush(identified);
    await pending;
    expect(flow.step()).toBe('result');
    expect(flow.canCheckIn()).toBe(true);
  });

  it('shows a not-found error and stays on identify', async () => {
    flow.begin();
    const pending = flow.identify('HSI00000');
    http
      .expectOne('/api/v1/device/kiosk/identify')
      .flush(
        { title: 'Not found', status: 404, code: 'PATIENT_NOT_FOUND' },
        { status: 404, statusText: 'Not Found' },
      );
    await pending;
    expect(flow.step()).toBe('identify');
    expect(flow.error()?.status).toBe(404);
  });

  it('checks in and shows the ticket with the tracker url', async () => {
    flow.begin();
    const identify = flow.identify('HSI10255');
    http.expectOne('/api/v1/device/kiosk/identify').flush(identified);
    await identify;

    const checkIn = flow.checkIn();
    const req = http.expectOne('/api/v1/device/kiosk/check-in');
    expect(req.request.body).toEqual({ identify_ref: 'p-1', language: 'ms', print: true });
    expect(req.request.headers.has('Idempotency-Key')).toBe(true);
    req.flush(checkedIn, { status: 201, statusText: 'Created' });
    await checkIn;

    expect(flow.step()).toBe('ticket');
    expect(flow.ticket()?.ticket).toBe('A0001');
    expect(flow.ticket()?.tracker_url).toBe('http://localhost:4200/t/tok-abc');
    expect(flow.ticket()?.existing).toBe(false);
  });

  it('registers the next family member against the first ticket (REQ-62)', async () => {
    flow.begin();
    const identify = flow.identify('HSI10401');
    http.expectOne('/api/v1/device/kiosk/identify').flush(identified);
    await identify;
    const first = flow.checkIn();
    http.expectOne('/api/v1/device/kiosk/check-in').flush(checkedIn, { status: 201, statusText: 'Created' });
    await first;
    expect(flow.step()).toBe('ticket');

    // "Daftar ahli keluarga seterusnya": back to the MRN screen with the first ticket as the anchor
    flow.addFamilyMember();
    expect(flow.step()).toBe('identify');
    expect(flow.groupToken()).toBe('tok-abc');
    expect(flow.ticket()).toBeNull();

    const identify2 = flow.identify('HSI10402');
    http.expectOne('/api/v1/device/kiosk/identify').flush({ ...identified, identify_ref: 'p-2' });
    await identify2;
    const second = flow.checkIn();
    const req = http.expectOne('/api/v1/device/kiosk/check-in');
    expect(req.request.body).toEqual({ identify_ref: 'p-2', language: 'ms', print: true, group_token: 'tok-abc' });
    const group = {
      group_id: 'g-1',
      size: 2,
      max: 4,
      members: [
        { visit_id: 'v-1', ticket: 'A0001', status: 'CHECKED_IN', current: false },
        { visit_id: 'v-2', ticket: 'A0002', status: 'CHECKED_IN', current: true },
      ],
    };
    req.flush(
      { ...checkedIn, ticket: 'A0002', tracker_token: 'tok-def', tracker_url: 'http://localhost:4200/t/tok-def', group },
      { status: 201, statusText: 'Created' },
    );
    await second;
    expect(flow.step()).toBe('ticket');
    expect(flow.ticket()?.ticket).toBe('A0002');
    expect(flow.ticket()?.group?.size).toBe(2);
    expect(flow.ticket()?.group?.members.map((m) => m.ticket)).toEqual(['A0001', 'A0002']);

    // "Selesai" forgets the family: the next patient starts a fresh registration
    flow.reset();
    expect(flow.groupToken()).toBeNull();
  });

  it('on 409 ALREADY_CHECKED_IN fetches the existing visit and shows its ticket', async () => {
    flow.begin();
    const identify = flow.identify('HSI10255');
    http.expectOne('/api/v1/device/kiosk/identify').flush({ ...identified, already_checked_in: true });
    await identify;

    const checkIn = flow.checkIn();
    http.expectOne('/api/v1/device/kiosk/check-in').flush(
      {
        title: 'Conflict',
        status: 409,
        code: 'ALREADY_CHECKED_IN',
        tracker_token: 'tok-old',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    http.expectOne('/api/v1/public/visits/tok-old').flush({
      visit_id: checkedIn.visit_id,
      ticket: 'A0001',
      status: 'CHECKED_IN',
      journey: checkedIn.journey,
    });
    await checkIn;

    expect(flow.step()).toBe('ticket');
    expect(flow.ticket()?.existing).toBe(true);
    expect(flow.ticket()?.ticket).toBe('A0001');
    expect(flow.ticket()?.tracker_url).toBe(trackerUrl('tok-old'));
  });

  it('on 425 BEFORE_WINDOW keeps the result step and exposes opens_at', async () => {
    flow.begin();
    const identify = flow.identify('HSI10255');
    http.expectOne('/api/v1/device/kiosk/identify').flush(identified);
    await identify;

    const checkIn = flow.checkIn();
    http.expectOne('/api/v1/device/kiosk/check-in').flush(
      {
        title: 'Too Early',
        status: 425,
        code: 'BEFORE_WINDOW',
        opens_at: '2026-12-06T01:00:00Z',
      },
      { status: 425, statusText: 'Too Early' },
    );
    await checkIn;

    expect(flow.step()).toBe('result');
    expect(flow.error()?.code).toBe('BEFORE_WINDOW');
    expect(flow.opensAt()).toBe('2026-12-06T01:00:00Z');
  });

  it('reset returns to the welcome screen', () => {
    flow.begin();
    flow.reset();
    expect(flow.step()).toBe('welcome');
    expect(flow.identified()).toBeNull();
  });
});

describe('App (kiosk shell)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(KIOSK_TRANSLATIONS),
      ],
    }).compileComponents();
  });

  it('renders the welcome screen in Bahasa Melayu with both check-in choices', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Hospital Sultan Ismail');
    expect(text).toContain('Langkah 1 daripada 2');
    expect(text).toContain('Masukkan MyKad');
    expect(text).toContain('Imbas kod QR');
    expect(text).toContain('Sila ke kaunter 1–4');
    fixture.destroy();
  });

  it('opens MRN entry from a welcome choice and translates to English', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const choice = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.choice');
    choice?.click();
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Masukkan nombor pendaftaran (MRN)',
    );

    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Enter your registration number (MRN)',
    );
    fixture.destroy();
  });
});

describe('App (ticket series)', () => {
  let http: HttpTestingController;
  let flow: KioskFlow;

  const seriesC = {
    code: 'C',
    name_ms: 'Pangkal 3',
    name_en: 'Series 3',
    counters_ms: 'Kaunter 8–10',
    counters_en: 'Counters 8–10',
  };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideQmsApi({ baseUrl: '/api/v1', deviceKey: 'dev-kiosk-1', deviceId: 'kiosk-1' }),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(KIOSK_TRANSLATIONS),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    flow = TestBed.inject(KioskFlow);
  });

  afterEach(() => http.verify());

  async function identifyWith(
    fixture: { whenStable(): Promise<unknown> },
    response: IdentifyResponse,
  ): Promise<void> {
    flow.begin();
    const pending = flow.identify('HSI10255');
    http.expectOne('/api/v1/device/kiosk/identify').flush(response);
    await pending;
    await settle(fixture);
  }

  it('shows the series and its counters on the result screen, in BM and EN', async () => {
    const fixture = TestBed.createComponent(App);
    await identifyWith(fixture, {
      ...identified,
      priority_flags: ['ELDERLY', 'PENSIONER', 'SOMETHING_NEW'],
      priority_category: 'ELDERLY',
      series: seriesC,
    });
    const el = fixture.nativeElement as HTMLElement;
    const series = el.querySelector('.series')?.textContent ?? '';
    expect(series).toContain('Nombor anda dari');
    expect(series).toContain('Pangkal 3');
    expect(series).toContain('Kaunter 8–10');
    expect(el.textContent).toContain('Pesara');
    expect(el.textContent).toContain('SOMETHING_NEW');

    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    const en = el.querySelector('.series')?.textContent ?? '';
    expect(en).toContain('Your number is from');
    expect(en).toContain('Series 3');
    expect(en).toContain('Counters 8–10');
    fixture.destroy();
  });

  it('sends a declared BLOOD_DONOR category on check-in', async () => {
    const fixture = TestBed.createComponent(App);
    await identifyWith(fixture, {
      ...identified,
      priority_category: 'STANDARD',
      series: { code: 'A', name_ms: 'Pangkal 1', counters_ms: 'Kaunter 1–4' },
      declarable_categories: [
        { code: 'BLOOD_DONOR', label_ms: 'penderma darah', label_en: 'blood donor', requires_proof: true },
      ],
    });
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector<HTMLButtonElement>('[data-category="BLOOD_DONOR"]');
    expect(toggle?.textContent).toContain('Saya penderma darah');
    expect(el.textContent).toContain('Sila tunjukkan buku/kad di kaunter');
    expect(el.textContent).not.toContain('Anda akan dilayan di kaunter keutamaan');

    toggle?.click();
    await settle(fixture);
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    expect(el.textContent).toContain('Anda akan dilayan di kaunter keutamaan');

    el.querySelector<HTMLButtonElement>('button.checkin')?.click();
    const req = http.expectOne('/api/v1/device/kiosk/check-in');
    expect(req.request.body).toEqual({
      identify_ref: 'p-1',
      language: 'ms',
      print: true,
      declared_categories: ['BLOOD_DONOR'],
    });
    req.flush({ ...checkedIn, ticket: 'C0009', series: seriesC }, { status: 201, statusText: 'Created' });
    await settle(fixture);
    expect(flow.step()).toBe('ticket');
    fixture.destroy();
  });

  it('does not offer a category the patient already has', async () => {
    const fixture = TestBed.createComponent(App);
    await identifyWith(fixture, {
      ...identified,
      priority_flags: ['BLOOD_DONOR'],
      declarable_categories: [{ code: 'BLOOD_DONOR', label_ms: 'penderma darah' }],
    });
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-category]')).toBeNull();
    fixture.destroy();
  });

  it('shows a redirect message instead of the check-in button', async () => {
    const fixture = TestBed.createComponent(App);
    await identifyWith(fixture, {
      ...identified,
      eligible: false,
      series: null,
      redirect: {
        message_ms: 'Sila daftar terus di kaunter pergigian, tingkat bawah',
        message_en: 'Please register at the dental counter downstairs',
      },
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.redirect')?.textContent).toContain('kaunter pergigian, tingkat bawah');
    expect(el.querySelector('button.checkin')).toBeNull();
    expect(flow.canCheckIn()).toBe(false);

    el.querySelector<HTMLButtonElement>('button.done')?.click();
    await settle(fixture);
    expect(flow.step()).toBe('welcome');
    fixture.destroy();
  });

  it('shows the redirect message from a 422 REDIRECT on check-in', async () => {
    const fixture = TestBed.createComponent(App);
    await identifyWith(fixture, identified);
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('button.checkin')?.click();
    http.expectOne('/api/v1/device/kiosk/check-in').flush(
      {
        title: 'Register elsewhere',
        status: 422,
        code: 'REDIRECT',
        message_ms: 'Daftar terus di kaunter pergigian, tingkat bawah',
        message_en: 'Register at the dental counter downstairs',
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    await settle(fixture);
    expect(flow.step()).toBe('result');
    expect(el.querySelector('.redirect')?.textContent).toContain('Daftar terus di kaunter pergigian');
    expect(el.querySelector('button.checkin')).toBeNull();
    fixture.destroy();
  });

  it('shows the series line on the ticket screen and the print block', async () => {
    const fixture = TestBed.createComponent(App);
    await identifyWith(fixture, identified);
    const checkIn = flow.checkIn();
    http.expectOne('/api/v1/device/kiosk/check-in').flush(
      {
        ...checkedIn,
        ticket: 'B0157',
        series: { code: 'B', name_ms: 'Pangkal 2', name_en: 'Series 2', counters_ms: 'Kaunter 5–7', counters_en: 'Counters 5–7' },
      },
      { status: 201, statusText: 'Created' },
    );
    await checkIn;
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-ticket-screen .series')?.textContent).toContain('Pangkal 2 · Kaunter 5–7');
    expect(el.querySelector('.print-ticket__series')?.textContent).toContain('Pangkal 2 · Kaunter 5–7');
    fixture.destroy();
  });
});
