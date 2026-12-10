import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideQmsApi, StaffSession, StationQueueView } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { FakeSseClient, provideFakeSse } from '../testing/fake-sse';
import { PharmacyPage } from './pharmacy.page';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const queue: StationQueueView = {
  station: { id: 'PHM-OP', name: 'Farmasi pesakit luar', type: 'PHARMACY', status: 'OPEN' },
  counts: { waiting: 3, called: 1, done: 12, no_show: 0, priority: 0 },
  entries: [
    {
      entry_id: 'p-1',
      ticket: 'A0101',
      status: 'WAITING',
      eligible: true,
      pharmacy_stage: 'READY',
      waiting_min: 9,
      patient: { name: 'Siti Nur', age: 30, sex: 'F', mrn: 'HSI30001' },
    },
    {
      entry_id: 'p-2',
      ticket: 'A0102',
      status: 'WAITING',
      eligible: false,
      reason: 'PHARMACY_SCREENING',
      pharmacy_stage: 'SCREENING',
      waiting_min: 2,
      patient: { name: 'Tan Ah Kow', age: 72, sex: 'M', mrn: 'HSI30002' },
    },
    {
      entry_id: 'p-3',
      ticket: 'A0100',
      status: 'CALLED',
      eligible: false,
      pharmacy_stage: 'READY',
      call_count: 1,
      waiting_min: 15,
      service_point: { id: 'PHM-C1', label: 'Counter 1' },
    },
  ],
  now_calling: [],
};

describe('PharmacyPage', () => {
  let http: HttpTestingController;
  let sse: FakeSseClient;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    sse = new FakeSseClient();
    await TestBed.configureTestingModule({
      imports: [PharmacyPage],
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
      access_token: 'tok-ph',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    TestBed.inject(StaffContext).set({
      actingUser: 'ph1',
      actingLocation: 'PHM-C2',
      stationIds: ['PHM-OP'],
      roles: ['PHARMACY'],
    });
  });

  afterEach(() => http.verify());

  async function open() {
    const fixture = TestBed.createComponent(PharmacyPage);
    await fixture.whenStable();
    http.expectOne('/api/v1/staff/stations/PHM-OP/queue').flush(queue);
    await settle(fixture);
    return fixture;
  }

  it('lays the prescriptions out by stage and selects the acting counter', async () => {
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-col="SCREENING"] [data-ticket="A0102"]')).not.toBeNull();
    expect(host.querySelector('[data-col="READY"] [data-ticket="A0101"]')).not.toBeNull();
    expect(host.querySelector('[data-col="CALLED"] [data-ticket="A0100"]')).not.toBeNull();
    expect(host.querySelector('[data-col="DISPENSED"]')?.textContent).toContain('12');
    expect(host.querySelector('.counter[aria-pressed="true"]')?.textContent).toContain('PHM-C2');
    expect(host.textContent).toContain('Counter 1');
    expect(sse.last.url).toBe('/api/v1/staff/stations/PHM-OP/stream');
    fixture.destroy();
  });

  it('the stage button posts the next stage (SCREENING -> PREPARATION) and moves the card', async () => {
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    const button = host.querySelector<HTMLButtonElement>(
      '[data-col="SCREENING"] [data-ticket="A0102"] [data-action="stage"]',
    );
    expect(button?.textContent).toContain('Mula sediakan');
    button?.click();
    await settle(fixture);

    const req = http.expectOne('/api/v1/staff/pharmacy/entries/p-2/stage');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ stage: 'PREPARATION' });
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-ph');
    expect(req.request.headers.has('Idempotency-Key')).toBe(true);
    req.flush({ entry: { ...queue.entries[1], pharmacy_stage: 'PREPARATION' } });
    await settle(fixture);

    expect(host.querySelector('[data-col="PREPARATION"] [data-ticket="A0102"]')).not.toBeNull();
    expect(host.querySelector('[data-col="SCREENING"] [data-ticket="A0102"]')).toBeNull();
    expect(
      host.querySelector('[data-col="PREPARATION"] [data-ticket="A0102"] [data-action="stage"]')?.textContent,
    ).toContain('Tanda sedia');
    fixture.destroy();
  });

  it('calls next on the selected counter', async () => {
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-action="call-next"]')?.click();
    await settle(fixture);
    const req = http.expectOne('/api/v1/staff/service-points/PHM-C2/call-next');
    expect(req.request.headers.get('X-Acting-Location')).toBe('PHM-C2');
    req.flush({
      entry: {
        ...queue.entries[0],
        status: 'CALLED',
        call_count: 1,
        service_point: { id: 'PHM-C2', label: 'Counter 2' },
      },
    });
    await settle(fixture);
    expect(host.querySelector('[data-col="CALLED"] [data-ticket="A0101"]')).not.toBeNull();
    expect(host.querySelector('[data-col="READY"] [data-ticket="A0101"]')).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('[data-action="call-next"]')?.disabled).toBe(true);
    fixture.destroy();
  });
});
