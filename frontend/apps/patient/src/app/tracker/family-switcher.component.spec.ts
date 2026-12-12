import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { VisitGroup } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { PATIENT_TRANSLATIONS } from '../patient.translations';
import { FamilySwitcherComponent } from './family-switcher.component';

const group: VisitGroup = {
  group_id: 'g-1',
  size: 2,
  max: 4,
  members: [
    { visit_id: 'v-1', ticket: 'A0021', status: 'IN_PROGRESS', current: true },
    { visit_id: 'v-2', ticket: 'A0022', status: 'CHECKED_IN', current: false },
  ],
};

describe('FamilySwitcherComponent (REQ-62)', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [FamilySwitcherComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(PATIENT_TRANSLATIONS),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function render() {
    const fixture = TestBed.createComponent(FamilySwitcherComponent);
    fixture.componentRef.setInput('group', group);
    fixture.componentRef.setInput('token', 'pt-1');
    fixture.detectChanges();
    return fixture;
  }

  it('lists every member, marks the current one and hides "add" without a poster', () => {
    const el: HTMLElement = render().nativeElement;
    const chips = el.querySelectorAll<HTMLButtonElement>('.chip');
    expect(chips.length).toBe(2);
    expect(chips[0].getAttribute('aria-current')).toBe('true');
    expect(chips[0].disabled).toBe(true);
    expect(chips[0].textContent).toContain('A0021');
    expect(chips[0].textContent).toContain('Dipanggil');
    expect(chips[1].textContent).toContain('A0022');
    expect(chips[1].textContent).toContain('Menunggu');
    expect(el.querySelector('[data-testid="family-add"]')).toBeNull();
  });

  it('fetches the tokens once through API-P20 and opens the sibling tracker', async () => {
    const fixture = render();
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-ticket="A0022"]')!.click();
    const req = http.expectOne('/api/v1/public/visits/pt-1/group');
    expect(req.request.method).toBe('GET');
    req.flush({ ...group, members: group.members.map((m) => ({ ...m, tracker_token: 'tok-' + m.visit_id })) });
    await fixture.whenStable();
    expect(nav).toHaveBeenCalledWith('/t/tok-v-2');
    expect(sessionStorage.getItem('hqs.group.g-1')).toContain('tok-v-2');

    // second tap: the cached tokens are used, no new request (verified by http.verify in afterEach)
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-ticket="A0022"]')!.click();
    await fixture.whenStable();
    expect(nav).toHaveBeenCalledTimes(2);
  });

  it('offers "Tambah ahli keluarga" when this phone came through a poster QR', () => {
    sessionStorage.setItem('hqs.poster', JSON.stringify({ lokasi: 'REG-MAIN', kod: 'abc' }));
    const el: HTMLElement = render().nativeElement;
    expect(el.querySelector('[data-testid="family-add"]')).not.toBeNull();
  });
});
