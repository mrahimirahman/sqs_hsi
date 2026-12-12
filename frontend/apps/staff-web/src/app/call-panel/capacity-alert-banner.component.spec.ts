import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideQmsApi, StaffSession } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { SseConnectionState, SseEvent } from '@hqs/sse';
import { Subject } from 'rxjs';
import { CapacityAlert } from '../management/management.api';
import { QueueFeed } from '../queue/queue-feed.service';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { CapacityAlertBannerComponent } from './capacity-alert-banner.component';

async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
}

const waitAlert: CapacityAlert = {
  id: 7,
  station: { id: 'CLN-ORT', name_bm: 'Klinik Ortopedik', name_en: 'Orthopaedic clinic', type: 'CLINIC' },
  kind: 'WAIT',
  value: 52,
  peak_value: 52,
  threshold: 45,
  raised_at: '2026-12-11T02:14:00Z',
  active: true,
};

describe('CapacityAlertBannerComponent', () => {
  let http: HttpTestingController;
  let events: Subject<SseEvent>;
  let state: ReturnType<typeof signal<SseConnectionState>>;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    events = new Subject<SseEvent>();
    state = signal<SseConnectionState>('live');
    await TestBed.configureTestingModule({
      imports: [CapacityAlertBannerComponent],
      providers: [
        provideQmsApi({ baseUrl: '/api/v1' }),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(STAFF_TRANSLATIONS),
        { provide: QueueFeed, useValue: { events$: events, state } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(StaffSession).set({ access_token: 'tok-1', expires_at: new Date(Date.now() + 3600_000).toISOString() });
    TestBed.inject(I18nService).setLang('ms');
  });

  afterEach(() => http.verify());

  async function open(alerts: CapacityAlert[] = []) {
    const fixture = TestBed.createComponent(CapacityAlertBannerComponent);
    fixture.componentRef.setInput('stationId', 'CLN-ORT');
    fixture.detectChanges();
    await fixture.whenStable();
    const req = http.expectOne('/api/v1/staff/stations/CLN-ORT/capacity-alerts');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
    req.flush(alerts);
    await settle(fixture);
    return fixture;
  }

  function banners(fixture: { nativeElement: HTMLElement }): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="capacity-alert"]'));
  }

  it('shows the active alert of the station from API-S26', async () => {
    const fixture = await open([waitAlert]);
    const [banner] = banners(fixture);
    expect(banner).toBeTruthy();
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.textContent).toContain('Masa menunggu melebihi 45 min di Klinik Ortopedik');
    expect(banner.textContent).toContain('52 min');
  });

  it('shows nothing without an active alert', async () => {
    const fixture = await open([]);
    expect(banners(fixture)).toHaveLength(0);
  });

  it('follows station.alert_raised and station.alert_cleared for its own station only', async () => {
    const fixture = await open([]);
    events.next({
      type: 'station.alert_raised',
      data: { station_id: 'CLN-MED', kind: 'WAIT', value: 60, threshold: 45, station_name: { ms: 'Klinik Perubatan', en: 'Medical clinic' } },
    });
    await settle(fixture);
    expect(banners(fixture)).toHaveLength(0);

    events.next({
      type: 'station.alert_raised',
      data: { alert_id: 9, station_id: 'CLN-ORT', kind: 'QUEUE_LENGTH', value: 31, threshold: 30, raised_at: '2026-12-11T02:30:00Z',
        station_name: { ms: 'Klinik Ortopedik', en: 'Orthopaedic clinic' } },
    });
    await settle(fixture);
    expect(banners(fixture)).toHaveLength(1);
    expect(banners(fixture)[0].getAttribute('data-kind')).toBe('QUEUE_LENGTH');
    expect(banners(fixture)[0].textContent).toContain('30');

    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect(banners(fixture)[0].textContent).toContain('Orthopaedic clinic');

    events.next({ type: 'station.alert_cleared', data: { station_id: 'CLN-ORT', kind: 'QUEUE_LENGTH', value: 20, threshold: 30 } });
    await settle(fixture);
    expect(banners(fixture)).toHaveLength(0);
  });

  it('reloads after the stream comes back from polling', async () => {
    const fixture = await open([]);
    state.set('polling');
    await settle(fixture);
    state.set('live');
    await settle(fixture);
    http.expectOne('/api/v1/staff/stations/CLN-ORT/capacity-alerts').flush([waitAlert]);
    await settle(fixture);
    expect(banners(fixture)).toHaveLength(1);
  });
});
