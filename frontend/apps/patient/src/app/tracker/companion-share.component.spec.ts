import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { PATIENT_TRANSLATIONS } from '../patient.translations';
import { CompanionShareComponent } from './companion-share.component';

const SHARE_URL = 'http://localhost:4200/t/pc_secret1';
const BASE = '/api/v1/public/visits/tok-9/companions';

async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
}

/** jsdom has no 2D canvas; the QR library only needs these. */
function stubCanvas(): void {
  const ctx = {
    clearRect: () => undefined,
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: () => undefined,
  };
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ctx) as unknown as HTMLCanvasElement['getContext'];
}

describe('CompanionShareComponent (API-P19)', () => {
  let http: HttpTestingController;
  let toast: ReturnType<typeof vi.fn>;
  const writeText = vi.fn(async () => undefined);

  beforeEach(async () => {
    localStorage.clear();
    stubCanvas();
    writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await TestBed.configureTestingModule({
      imports: [CompanionShareComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(PATIENT_TRANSLATIONS),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    toast = vi.fn();
    TestBed.inject(ToastService).show = toast as unknown as ToastService['show'];
  });

  afterEach(() => http.verify());

  function create() {
    const fixture = TestBed.createComponent(CompanionShareComponent);
    fixture.componentRef.setInput('token', 'tok-9');
    fixture.detectChanges();
    return fixture;
  }

  it('offers sharing in Bahasa Melayu and English without calling the server first', async () => {
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="companion-create"]')?.textContent).toContain('Kongsi dengan peneman');
    http.expectNone(BASE);
    TestBed.inject(I18nService).setLang('en');
    await settle(fixture);
    expect(el.querySelector('[data-testid="companion-create"]')?.textContent).toContain('Share with a companion');
  });

  it('creates a link, shows its QR code and URL, copies it and lists it', async () => {
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="companion-create"]') as HTMLButtonElement).click();
    await settle(fixture);

    const post = http.expectOne(BASE);
    expect(post.request.method).toBe('POST');
    post.flush(
      { companion_id: 'c1', share_url: SHARE_URL, expires_at: '2026-12-11T15:59:59Z', companion_max: 2 },
      { status: 201, statusText: 'Created' },
    );
    await settle(fixture);
    http.expectOne({ url: BASE, method: 'GET' }).flush({
      companion_max: 2,
      active: 1,
      items: [{ companion_id: 'c1', created_at: '2026-12-11T02:30:00Z', active: true, push_subscribed: true }],
    });
    await settle(fixture);

    expect(el.querySelector('[data-testid="companion-qr"] canvas')).not.toBeNull();
    expect(el.querySelector('[data-testid="companion-url"]')?.textContent).toContain(SHARE_URL);
    expect(el.textContent).toContain('Pautan peneman aktif (1/2)');
    expect(el.textContent).toContain('notifikasi hidup');
    expect(el.querySelectorAll('[data-testid="companion-link"]')).toHaveLength(1);

    (el.querySelector('[data-testid="companion-copy"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(writeText).toHaveBeenCalledWith(SHARE_URL);
    expect(toast).toHaveBeenCalledWith('Pautan disalin');
  });

  it('revokes a link and hides its QR code', async () => {
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="companion-create"]') as HTMLButtonElement).click();
    await settle(fixture);
    http.expectOne(BASE).flush({ companion_id: 'c1', share_url: SHARE_URL, expires_at: 'x' }, { status: 201, statusText: 'Created' });
    await settle(fixture);
    http.expectOne(BASE).flush({ companion_max: 2, active: 1, items: [{ companion_id: 'c1', active: true }] });
    await settle(fixture);

    (el.querySelector('[data-testid="companion-revoke"]') as HTMLButtonElement).click();
    await settle(fixture);
    const del = http.expectOne(`${BASE}/c1`);
    expect(del.request.method).toBe('DELETE');
    del.flush(null, { status: 204, statusText: 'No Content' });
    await settle(fixture);
    http.expectOne(BASE).flush({ companion_max: 2, active: 0, items: [{ companion_id: 'c1', active: false }] });
    await settle(fixture);

    expect(toast).toHaveBeenCalledWith('Pautan peneman dibatalkan');
    expect(el.querySelector('[data-testid="companion-qr"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="companion-link"]')).toHaveLength(0);
  });

  it('explains the limit on 409 TOO_MANY_COMPANIONS and still lists the links to revoke', async () => {
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="companion-create"]') as HTMLButtonElement).click();
    await settle(fixture);
    http.expectOne(BASE).flush(
      { title: 'Conflict', status: 409, code: 'TOO_MANY_COMPANIONS', companion_max: 2 },
      { status: 409, statusText: 'Conflict' },
    );
    await settle(fixture);
    http.expectOne(BASE).flush({
      companion_max: 2,
      active: 2,
      items: [
        { companion_id: 'c1', active: true },
        { companion_id: 'c2', active: true },
      ],
    });
    await settle(fixture);
    expect(toast).toHaveBeenCalledWith('Maksimum 2 peneman. Batalkan satu pautan dahulu.');
    expect(el.querySelectorAll('[data-testid="companion-revoke"]')).toHaveLength(2);
  });
});
