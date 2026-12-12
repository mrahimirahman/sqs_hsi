import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideQmsApi, StaffSession } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { StaffContext } from '../auth/staff-context.service';
import { staffHeadersInterceptor } from '../auth/staff-headers.interceptor';
import { SatisfactionReport } from '../management/management.api';
import { STAFF_TRANSLATIONS } from '../staff.translations';
import { faceIcon, klDate, SatisfactionPage } from './satisfaction.page';

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}

const URL_ = '/api/v1/admin/reports/satisfaction';

const report: SatisfactionReport = {
  from: '2026-12-05',
  to: '2026-12-07',
  totals: { ratings: 4, average: 3.25, distribution: [1, 0, 1, 1, 1], completed_visits: 5, response_rate: 0.8 },
  stations: [
    {
      station: { id: 'CLN-ORT', name_bm: 'Klinik Ortopedik', name_en: 'Orthopaedic clinic', type: 'CLINIC' },
      ratings: 3, average: 4, distribution: [0, 0, 1, 1, 1], completed_visits: 4, response_rate: 0.75,
    },
    {
      station: { id: 'CLN-MED', name_bm: 'Klinik Perubatan', name_en: 'Medical clinic', type: 'CLINIC' },
      ratings: 1, average: 1, distribution: [1, 0, 0, 0, 0], completed_visits: 1, response_rate: 1,
    },
  ],
  days: [
    { date: '2026-12-05', ratings: 3, average: 3, distribution: [1, 0, 1, 0, 1], completed_visits: 4, response_rate: 0.75 },
    { date: '2026-12-06', ratings: 1, average: 4, distribution: [0, 0, 0, 1, 0], completed_visits: 1, response_rate: 1 },
    { date: '2026-12-07', ratings: 0, average: null, distribution: [0, 0, 0, 0, 0], completed_visits: 0, response_rate: null },
  ],
  rows: [],
};

describe('SatisfactionPage', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SatisfactionPage],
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
    TestBed.inject(StaffSession).set({ access_token: 'tok-mgr', expires_at: new Date(Date.now() + 3600_000).toISOString() });
    TestBed.inject(StaffContext).set({ actingUser: 'mgr1', actingLocation: '', stationIds: [], roles: ['MANAGEMENT'] });
  });

  afterEach(() => http.verify());

  async function open() {
    const fixture = TestBed.createComponent(SatisfactionPage);
    await fixture.whenStable();
    const req = http.expectOne((r) => r.url === URL_);
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-mgr');
    // default range: the last 7 days including today (Malaysian time)
    const to = klDate(new Date());
    expect(req.request.params.get('to')).toBe(to);
    const from = req.request.params.get('from') as string;
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(6);
    req.flush(report);
    await settle(fixture);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the totals, the per-clinic table with faces and distribution, and the daily trend', async () => {
    const { fixture, el } = await open();
    expect(el.querySelector('[data-testid="tile-ratings"]')?.textContent?.trim()).toBe('4');
    expect(el.querySelector('[data-testid="tile-average"]')?.textContent).toContain('3.25');
    expect(el.querySelector('[data-testid="tile-rate"]')?.textContent).toContain('80%');

    const rows = [...el.querySelectorAll('[data-testid="clinic-table"] tbody tr[data-station]')];
    expect(rows.map((r) => r.getAttribute('data-station'))).toEqual(['CLN-ORT', 'CLN-MED']);
    expect(rows[0].textContent).toContain('Klinik Ortopedik');
    expect(rows[0].querySelector('.sat-face')?.textContent).toBe('sentiment_satisfied');
    expect(rows[1].querySelector('.sat-face')?.textContent).toBe('sentiment_very_dissatisfied');
    // only the non-zero scores are drawn, each sized by its count
    const segs = [...rows[0].querySelectorAll<HTMLElement>('.sat-dist__seg')];
    expect(segs.map((s) => s.getAttribute('data-score'))).toEqual(['3', '4', '5']);
    expect(rows[0].querySelector('.sat-dist')?.getAttribute('aria-label')).toContain('Skor 5: 1');
    expect(rows[0].textContent).toContain('75%');

    const bars = [...el.querySelectorAll('[data-testid="trend"] g.sat-trend__bar')];
    expect(bars.map((b) => b.getAttribute('data-date'))).toEqual(['2026-12-05', '2026-12-06', '2026-12-07']);
    expect(bars[0].querySelector('rect')).toBeTruthy();
    expect(bars[2].querySelector('rect')).toBeNull(); // no ratings that day
    expect(bars[1].querySelector('title')?.textContent).toContain('purata 4.00, 1 penilaian');
    const h0 = Number(bars[0].querySelector('rect')?.getAttribute('height'));
    const h1 = Number(bars[1].querySelector('rect')?.getAttribute('height'));
    expect(h1).toBeGreaterThan(h0);
    fixture.destroy();
  });

  it('reloads for a new range and refuses an inverted one', async () => {
    const { fixture, el } = await open();
    const from = el.querySelector<HTMLInputElement>('[data-testid="from"]') as HTMLInputElement;
    const to = el.querySelector<HTMLInputElement>('[data-testid="to"]') as HTMLInputElement;
    from.value = '2026-12-01';
    from.dispatchEvent(new Event('input'));
    to.value = '2026-12-03';
    to.dispatchEvent(new Event('input'));
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-testid="apply"]')?.click();
    await settle(fixture);
    const req = http.expectOne((r) => r.url === URL_);
    expect(req.request.params.get('from')).toBe('2026-12-01');
    expect(req.request.params.get('to')).toBe('2026-12-03');
    req.flush({ ...report, stations: [], days: [] });
    await settle(fixture);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="clinic-table"]')?.textContent).toContain('Tiada penilaian dalam julat ini');

    from.value = '2026-12-09';
    from.dispatchEvent(new Event('input'));
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-testid="apply"]')?.click();
    await settle(fixture);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="report-error"]')?.textContent).toContain('Tarikh mula');
    fixture.destroy();
  });

  it('downloads the CSV for the same range', async () => {
    // jsdom cannot navigate: record the download link instead of following it
    const downloads: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    };
    try {
      const { fixture, el } = await open();
      el.querySelector<HTMLButtonElement>('[data-testid="csv"]')?.click();
      await settle(fixture);
      const req = http.expectOne((r) => r.url === URL_ && r.params.get('format') === 'csv');
      expect(req.request.responseType).toBe('text');
      expect(req.request.headers.get('Authorization')).toBe('Bearer tok-mgr');
      expect(req.request.params.get('to')).toBe(klDate(new Date()));
      req.flush('date,station_id\r\n');
      await settle(fixture);
      if (typeof URL.createObjectURL === 'function') {
        expect(downloads).toEqual([`laporan-kepuasan-${req.request.params.get('from')}-${req.request.params.get('to')}.csv`]);
      }
      fixture.destroy();
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
  });

  it('maps averages to faces', () => {
    expect(faceIcon(1.2)).toBe('sentiment_very_dissatisfied');
    expect(faceIcon(2.6)).toBe('sentiment_neutral');
    expect(faceIcon(4.6)).toBe('sentiment_very_satisfied');
    expect(faceIcon(null)).toBe('sentiment_neutral');
  });
});
