import { TestBed } from '@angular/core/testing';
import { TrackerPositionEvent, VisitView } from '@hqs/api';
import { COMMON_TRANSLATIONS, I18nService, provideTranslations } from '@hqs/i18n';
import { PATIENT_TRANSLATIONS } from '../patient.translations';
import { LAB_TRACKER_TRANSLATIONS, labMessage, localCounter } from './lab-status';
import { TrackerStore } from './tracker.store';
import { WaitingCardComponent } from './waiting-card.component';

const LAB = { id: 'LAB-01', name: 'Makmal darah', type: 'LAB' } as const;
const ORT = { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' } as const;

function visit(lab: VisitView['lab'], extra: Partial<VisitView> = {}): VisitView {
  return {
    visit_id: 'v-1',
    ticket: 'A1024',
    status: 'IN_PROGRESS',
    journey: [
      { seq: 1, station: LAB, status: lab?.stage === 'COLLECTED' || lab?.stage === 'RESULT_READY' ? 'DONE' : 'ACTIVE' },
      { seq: 2, station: ORT, status: 'PLANNED' },
    ],
    lab,
    ...extra,
  };
}

describe('labMessage (V16 tracker lab messages)', () => {
  it('called to the lab: "Sila ke Makmal darah, Kaunter 2" with the fasting note', () => {
    const m = labMessage(visit({ stage: 'CALLED', service_point: 'Counter 2', fasting: true }), 'ms');
    expect(m).toEqual({
      key: 'tracker.lab.go',
      params: { station: 'Makmal darah', counter: 'Kaunter 2' },
      note: 'tracker.lab.fasting',
      idle: false,
    });
    expect(labMessage(visit({ stage: 'CALLED', service_point: 'Counter 2' }), 'en')?.params['counter']).toBe('Counter 2');
  });

  it('sample taken while the clinic waits: "tunggu keputusan", tiles hidden', () => {
    const m = labMessage(visit({ stage: 'COLLECTED', awaiting_result: true }), 'ms');
    expect(m?.key).toBe('tracker.lab.collected_wait');
    expect(m?.note).toBe('tracker.lab.collected_wait.note');
    expect(m?.idle).toBe(true);
  });

  it('sample taken and the clinic is live: "sila ke Klinik Ortopedik"', () => {
    const m = labMessage(visit({ stage: 'COLLECTED', awaiting_result: false, next_station: ORT }), 'ms');
    expect(m).toEqual({ key: 'tracker.lab.collected_go', params: { station: 'Klinik Ortopedik' }, idle: false });
    expect(labMessage(visit({ stage: 'RESULT_READY', next_station: ORT }), 'ms')?.key).toBe('tracker.lab.result_ready_go');
  });

  it('says nothing when the lab is not the story: no lab, plain waiting, pharmacy next, visit done', () => {
    expect(labMessage(visit(null), 'ms')).toBeNull();
    expect(labMessage(visit({ stage: 'WAITING', fasting: false }), 'ms')).toBeNull();
    expect(labMessage(visit({ stage: 'COLLECTED', next_station: { id: 'PHM-OP', name: 'Farmasi', type: 'PHARMACY' } }), 'ms')).toBeNull();
    expect(labMessage(visit({ stage: 'COLLECTED' }, { status: 'COMPLETED' }), 'ms')).toBeNull();
    expect(labMessage(visit({ stage: 'WAITING', fasting: true }), 'ms')?.note).toBe('tracker.lab.fasting');
  });

  it('localises the seed counter labels in BM only', () => {
    expect(localCounter('Counter 6', 'ms')).toBe('Kaunter 6');
    expect(localCounter('Counter 6', 'en')).toBe('Counter 6');
    expect(localCounter(null, 'ms')).toBe('');
  });

  it('every message has a BM and an EN text', () => {
    expect(Object.keys(LAB_TRACKER_TRANSLATIONS['ms']).sort()).toEqual(Object.keys(LAB_TRACKER_TRANSLATIONS['en']).sort());
  });
});

describe('WaitingCardComponent with a lab step', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WaitingCardComponent],
      providers: [
        provideTranslations(COMMON_TRANSLATIONS),
        provideTranslations(PATIENT_TRANSLATIONS),
        provideTranslations(LAB_TRACKER_TRANSLATIONS),
      ],
    }).compileComponents();
  });

  function render(v: VisitView): HTMLElement {
    const fixture = TestBed.createComponent(WaitingCardComponent);
    fixture.componentRef.setInput('visit', v);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows "Sila ke Makmal darah, Kaunter 2" and lists the lab step in the journey', () => {
    const host = render(
      visit(
        { stage: 'CALLED', service_point: 'Counter 2' },
        { current: { station: { id: 'LAB-01', name: 'Makmal darah' }, entry_status: 'CALLED', service_point: 'Counter 2' } },
      ),
    );
    expect(host.querySelector('.title')?.textContent).toContain('Sila ke Makmal darah, Kaunter 2');
    expect(host.querySelector('.journey')?.textContent).toContain('Makmal darah');
    expect(host.querySelector('.journey')?.textContent).toContain('Klinik Ortopedik');
  });

  it('shows "Sampel diambil — tunggu keputusan" without the position tiles', () => {
    const host = render(visit({ stage: 'COLLECTED', awaiting_result: true }));
    expect(host.querySelector('.title')?.textContent).toContain('Sampel diambil — tunggu keputusan');
    expect(host.querySelector('[data-testid="lab-note"]')?.textContent).toContain('keputusan makmal sedia');
    expect(host.querySelector('.tiles')).toBeNull();
  });

  it('shows "Sampel diambil — sila ke Klinik Ortopedik" in English too', () => {
    TestBed.inject(I18nService).setLang('en');
    const host = render(
      visit(
        { stage: 'COLLECTED', next_station: ORT },
        { current: { station: { id: 'CLN-ORT', name: 'Klinik Ortopedik' }, entry_status: 'WAITING', ahead: 3 } },
      ),
    );
    expect(host.querySelector('.title')?.textContent).toContain('Sample taken — please go to Klinik Ortopedik');
    expect(host.querySelector('.tiles')).not.toBeNull();
    TestBed.inject(I18nService).setLang('ms');
  });
});

describe('TrackerStore after the lab sample', () => {
  it('reloads the snapshot when the lab entry is done with nothing live after it', () => {
    const store = new TrackerStore();
    store.setVisit(visit({ stage: 'CALLED', service_point: 'Counter 2' }, { current: { station: { id: 'LAB-01', name: 'Makmal darah' }, entry_status: 'CALLED' } }));
    const done: TrackerPositionEvent = { station: { id: 'LAB-01', name: 'Makmal darah' }, entry_status: 'DONE', lab_stage: 'COLLECTED' };
    expect(store.apply({ type: 'tracker.position', data: done })).toBe('refresh');
    expect(store.isCalled()).toBe(false);
  });
});
