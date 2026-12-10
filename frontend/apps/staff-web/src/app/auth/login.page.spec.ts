import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideQmsApi, StaffSession } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { LoginPage } from './login.page';
import { StaffContext } from './staff-context.service';
import { staffHeadersInterceptor } from './staff-headers.interceptor';

/** Let promise chains resolve and the zoneless scheduler run change detection. */
async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const expiresAt = new Date(Date.now() + 8 * 3600_000).toISOString();

describe('LoginPage (dev login)', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginPage],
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
  });

  afterEach(() => http.verify());

  it('is labelled as the development login', async () => {
    const fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Log masuk pembangunan / Dev login (CAS in pilot)');
    expect(text).toContain('Log masuk pembangunan');
    fixture.destroy();
  });

  it('stores the token and sends Bearer + X-Acting-* on the next staff request', async () => {
    const fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();

    const form = (fixture.nativeElement as HTMLElement).querySelector('form');
    expect(form).not.toBeNull();
    form?.dispatchEvent(new Event('submit'));
    await settle(fixture);

    const login = http.expectOne('/api/v1/auth/dev-login');
    expect(login.request.method).toBe('POST');
    expect(login.request.body).toEqual({
      username: 'drsiti',
      roles: ['CLINIC'],
      station_ids: ['CLN-ORT'],
    });
    login.flush({ access_token: 'tok-1', token_type: 'Bearer', expires_at: expiresAt });
    await settle(fixture);

    const me = http.expectOne('/api/v1/staff/me');
    expect(me.request.headers.get('Authorization')).toBe('Bearer tok-1');
    expect(me.request.headers.get('X-Acting-User')).toBe('drsiti');
    expect(me.request.headers.get('X-Acting-Location')).toBe('ORT-R3');
    expect(me.request.headers.get('Accept-Language')).toBe('ms');
    me.flush({
      user_id: 'drsiti',
      roles: ['CLINIC'],
      station_ids: ['CLN-ORT'],
      facility: 'HSI',
      acting_user: 'drsiti',
      acting_location: 'ORT-R3',
    });
    await settle(fixture);

    const session = TestBed.inject(StaffSession);
    expect(session.token()).toBe('tok-1');
    expect(session.isLoggedIn()).toBe(true);
    const context = TestBed.inject(StaffContext);
    expect(context.actingUser()).toBe('drsiti');
    expect(context.stationIds()).toEqual(['CLN-ORT']);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Log masuk sebagai drsiti');
    expect(text).toContain('CLN-ORT');
    expect(text).toContain('Buka panel panggilan');
    fixture.destroy();
  });

  it('shows the problem detail when the dev login is refused', async () => {
    const fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector('form')?.dispatchEvent(new Event('submit'));
    await settle(fixture);
    http
      .expectOne('/api/v1/auth/dev-login')
      .flush(
        { title: 'Not Found', status: 404, code: 'NOT_FOUND', detail: 'dev login not found' },
        { status: 404, statusText: 'Not Found' },
      );
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Log masuk gagal: dev login not found',
    );
    expect(TestBed.inject(StaffSession).isLoggedIn()).toBe(false);
    fixture.destroy();
  });
});
