import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { VisitView } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { of } from 'rxjs';
import { PATIENT_TRANSLATIONS } from '../patient.translations';
import { TrackerPage } from './tracker.page';

const waiting: VisitView = {
  visit_id: '7d1a7a0e-0000-4000-8000-000000000009',
  ticket: 'A0007',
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
  journey: [{ seq: 1, station: { id: 'CLN-ORT', name: 'Klinik Ortopedik' }, status: 'ACTIVE' }],
  presence: 'PHYSICAL',
  patient: { masked_name: 'Z***** B**** I*****' },
  role: 'companion',
};

async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('TrackerPage with a companion link (API-P19)', () => {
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
        { provide: ActivatedRoute, useValue: { paramMap: of(new Map([['token', 'pc-1']])) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function render(visit: VisitView) {
    const fixture = TestBed.createComponent(TrackerPage);
    await fixture.whenStable();
    http.match('/api/v1/public/visits/pc-1').forEach((req) => req.flush(visit));
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the companion banner and the same position, but no actions for the patient', async () => {
    const { fixture, el } = await render(waiting);
    expect(el.querySelector('[data-testid="companion-banner"]')?.textContent).toContain(
      'Anda mengikuti giliran sebagai peneman',
    );
    expect(el.textContent).toContain('A0007');
    expect(el.textContent).toContain('Sedang dipanggil: A0004');
    // Web Push for this visit stays available to the companion
    expect(el.textContent).toContain('Hidupkan notifikasi (percuma)');
    expect(el.querySelector('[data-testid="reminder-opt-in"]')).toBeNull();
    expect(el.querySelector('[data-testid="companion-share"]')).toBeNull();
    expect(el.querySelector('app-location-checkin')).toBeNull();

    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect(el.querySelector('[data-testid="companion-banner"]')?.textContent).toContain(
      'You are following as a companion',
    );
    fixture.destroy();
  });

  it('the patient sees the share card and no banner', async () => {
    const { fixture, el } = await render({ ...waiting, role: 'patient' });
    expect(el.querySelector('[data-testid="companion-banner"]')).toBeNull();
    expect(el.querySelector('[data-testid="companion-share"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="reminder-opt-in"]')).not.toBeNull();
    fixture.destroy();
  });

  it('on the called screen the companion can only close it, not answer "Saya dalam perjalanan"', async () => {
    const { fixture, el } = await render({
      ...waiting,
      current: { ...waiting.current, entry_status: 'CALLED', service_point: 'Bilik 3' },
    });
    const button = el.querySelector('[data-testid="called-proceed"]') as HTMLButtonElement;
    expect(button.textContent).toContain('Faham');
    expect(el.textContent).not.toContain('Saya dalam perjalanan');
    button.click();
    await settle(fixture);
    http.expectNone('/api/v1/public/visits/pc-1/on-my-way');
    expect(el.querySelector('[data-testid="called-proceed"]')).toBeNull();
    fixture.destroy();
  });

  it('shows no rating or reminder when the visit is complete', async () => {
    const { fixture, el } = await render({ ...waiting, status: 'COMPLETED', current: null });
    expect(el.textContent).toContain('Lawatan selesai');
    expect(el.querySelector('[data-testid="rating"]')).toBeNull();
    expect(el.querySelector('[data-testid="reminder-opt-in"]')).toBeNull();
    fixture.destroy();
  });

  it('explains a revoked link (404 LINK_REVOKED)', async () => {
    const fixture = TestBed.createComponent(TrackerPage);
    await fixture.whenStable();
    http.match('/api/v1/public/visits/pc-1').forEach((req) =>
      req.flush(
        { title: 'Not Found', status: 404, code: 'LINK_REVOKED', detail: 'withdrawn' },
        { status: 404, statusText: 'Not Found' },
      ),
    );
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Pautan peneman ini telah dibatalkan');
    fixture.destroy();
  });
});
