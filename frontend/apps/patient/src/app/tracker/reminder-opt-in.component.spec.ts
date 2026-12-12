import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { of } from 'rxjs';
import { PATIENT_TRANSLATIONS } from '../patient.translations';
import { ReminderOptInComponent } from './reminder-opt-in.component';

const ENDPOINT = 'https://push.example/send/abc';

async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('ReminderOptInComponent (API-P17)', () => {
  let http: HttpTestingController;
  const requestSubscription = vi.fn(async () => ({
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p256', auth: 'au' } }),
  }));

  beforeEach(async () => {
    localStorage.clear();
    requestSubscription.mockClear();
    await TestBed.configureTestingModule({
      imports: [ReminderOptInComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(PATIENT_TRANSLATIONS),
        { provide: SwPush, useValue: { isEnabled: true, requestSubscription, subscription: of(null) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function create() {
    const fixture = TestBed.createComponent(ReminderOptInComponent);
    fixture.componentRef.setInput('token', 'tok-9');
    fixture.detectChanges();
    return fixture;
  }

  it('offers the reminder in Bahasa Melayu and in English', async () => {
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="reminder-on"]')?.textContent).toContain(
      'Ingatkan saya untuk temujanji akan datang',
    );
    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect(el.querySelector('[data-testid="reminder-on"]')?.textContent).toContain(
      'Remind me about future appointments',
    );
  });

  it('subscribes the browser and registers it under the visit token, then offers to turn it off', async () => {
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="reminder-on"]') as HTMLButtonElement).click();
    await settle(fixture);

    http.expectOne('/api/v1/public/push/config').flush({ enabled: true, vapid_public_key: 'BKey' });
    await settle(fixture);
    expect(requestSubscription).toHaveBeenCalledWith({ serverPublicKey: 'BKey' });

    const post = http.expectOne('/api/v1/public/visits/tok-9/reminder-subscription');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256', auth: 'au' },
      language: 'ms',
    });
    post.flush({ subscription_id: 's1', reminders: true }, { status: 201, statusText: 'Created' });
    await settle(fixture);

    expect(el.textContent).toContain('Peringatan temujanji dihidupkan');
    const off = el.querySelector('[data-testid="reminder-off"]') as HTMLButtonElement;
    expect(off.textContent).toContain('Matikan peringatan');

    off.click();
    await settle(fixture);
    const del = http.expectOne('/api/v1/public/visits/tok-9/reminder-subscription');
    expect(del.request.method).toBe('DELETE');
    expect(del.request.body).toEqual({ endpoint: ENDPOINT });
    del.flush(null, { status: 204, statusText: 'No Content' });
    await settle(fixture);
    expect(el.querySelector('[data-testid="reminder-on"]')).not.toBeNull();
  });

  it('remembers on this browser that reminders are on for this visit', () => {
    localStorage.setItem('hqs.reminders.tok-9', ENDPOINT);
    const fixture = create();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="reminder-off"]')).not.toBeNull();
  });
});
