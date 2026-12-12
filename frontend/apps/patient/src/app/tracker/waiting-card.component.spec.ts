import { TestBed } from '@angular/core/testing';
import { TrackerPosition, VisitView } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { PATIENT_TRANSLATIONS } from '../patient.translations';
import { estimateLabel, WaitingCardComponent } from './waiting-card.component';

function visit(current: VisitView['current']): VisitView {
  return {
    visit_id: '7d1a7a0e-0000-4000-8000-000000000011',
    ticket: 'A0011',
    status: 'CHECKED_IN',
    current,
    journey: [{ seq: 1, station: { id: 'CLN-ORT', name: 'Klinik Ortopedik' }, status: 'ACTIVE' }],
    presence: 'PHYSICAL',
  };
}

const base: TrackerPosition = {
  station: { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' },
  entry_status: 'WAITING',
  position: 5,
  ahead: 4,
  now_calling: 'A0006',
  held: false,
};

describe('estimateLabel', () => {
  it('prefers the range and falls back to the single figure', () => {
    expect(estimateLabel({ low: 15, high: 25 }, 15)).toEqual({ kind: 'range', low: 15, high: 25 });
    expect(estimateLabel({ low: 0, high: 0 }, 0)).toEqual({ kind: 'single', n: 0 });
    expect(estimateLabel(null, 12)).toEqual({ kind: 'single', n: 12 });
    expect(estimateLabel(undefined, null)).toBeNull();
  });
});

describe('WaitingCardComponent estimate tile (spec/02 §7.1)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WaitingCardComponent],
      providers: [provideTranslations(COMMON_TRANSLATIONS), provideTranslations(PATIENT_TRANSLATIONS)],
    }).compileComponents();
    TestBed.inject(I18nService).setLang('ms');
  });

  function render(current: VisitView['current']): HTMLElement {
    const fixture = TestBed.createComponent(WaitingCardComponent);
    fixture.componentRef.setInput('visit', visit(current));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows "~15–25 min" when the tracker carries a range', () => {
    const el = render({ ...base, estimate_min: 15, estimate_range: { low: 15, high: 25 }, estimate_source: 'blend', estimate_confidence: 'high' });
    const tile = el.querySelector('[data-testid="estimate"]') as HTMLElement;
    expect(tile.textContent?.trim()).toBe('~15–25 min');
    expect(tile.getAttribute('data-source')).toBe('blend');
    expect(tile.getAttribute('title')).toBeNull();
  });

  it('keeps the single "~N min" without a range (older core)', () => {
    const el = render({ ...base, estimate_min: 12 });
    expect(el.querySelector('[data-testid="estimate"]')?.textContent?.trim()).toBe('~12 min');
  });

  it('marks a rough estimate when the history is thin', () => {
    const el = render({ ...base, estimate_min: 20, estimate_range: { low: 20, high: 30 }, estimate_source: 'live', estimate_confidence: 'low' });
    const tile = el.querySelector('[data-testid="estimate"]') as HTMLElement;
    expect(tile.textContent?.trim()).toBe('~20–30 min');
    expect(tile.getAttribute('title')).toContain('Anggaran kasar');
  });

  it('shows a dash without any estimate', () => {
    const el = render({ ...base, estimate_min: null });
    expect(el.querySelector('[data-testid="estimate"]')?.textContent?.trim()).toBe('–');
  });
});
