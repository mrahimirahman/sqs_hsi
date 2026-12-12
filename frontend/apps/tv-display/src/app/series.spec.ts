import { TestBed } from '@angular/core/testing';
import { DisplaySnapshot } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { SeriesColumnComponent } from './series-column.component';
import { isSeriesStation, learnSeries, seriesCodeOf, seriesColumns } from './series';
import { TvStore } from './tv.store';
import { TV_TRANSLATIONS } from './tv.translations';

const REG = { id: 'REG-01', name: 'Pendaftaran', type: 'REGISTRATION' as const };
const ORT = { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC' as const };
const PANGKAL_3 = { ms: 'Pangkal 3', en: 'Series 3' };
const C_COUNTERS = { ms: 'Kaunter 8–10', en: 'Counters 8–10' };

describe('series grouping', () => {
  it('takes the series from the payload, else the ticket letter', () => {
    expect(seriesCodeOf({ ticket: 'C0004', series: 'c' })).toBe('C');
    expect(seriesCodeOf({ ticket: 'B0017' })).toBe('B');
    expect(seriesCodeOf({ ticket: 'A0031', series: null })).toBe('A');
    expect(seriesCodeOf({ ticket: '0042' })).toBe('');
  });

  it('splits registration stations only; clinic tickets carry a series too but keep one column', () => {
    const call = { ticket: 'C0004', station_id: 'CLN-ORT', service_point_label: 'Room 3', series_name: PANGKAL_3 };
    expect(isSeriesStation(REG, [])).toBe(true);
    expect(isSeriesStation(ORT, [call])).toBe(false);
    // no station type in the payload: counters with a series name mean a registration hall
    expect(isSeriesStation({ id: 'REG-01', name: 'Pendaftaran' }, [{ ...call, station_id: 'REG-01', service_point_label: 'Counter 8' }])).toBe(true);
    expect(isSeriesStation({ id: 'CLN-ORT', name: 'Klinik' }, [call])).toBe(false);
  });

  it('builds one column per series in code order with its own current and recent calls', () => {
    const now = [
      { ticket: 'C0004', station_id: 'REG-01', service_point_label: 'Counter 8', series_name: PANGKAL_3, counters: C_COUNTERS, at: '2026-12-11T00:52:00Z' },
      { ticket: 'A0031', station_id: 'REG-01', service_point_label: 'Counter 2', at: '2026-12-11T00:50:00Z' },
      { ticket: 'A0032', station_id: 'REG-01', service_point_label: 'Counter 3', at: '2026-12-11T00:51:00Z' },
      { ticket: 'A0005', station_id: 'CLN-ORT', service_point_label: 'Room 3', at: '2026-12-11T00:53:00Z' },
    ];
    const recent = [
      { ticket: 'A0028', station_id: 'REG-01', service_point_label: 'Counter 1', at: '2026-12-11T00:40:00Z' },
      { ticket: 'A0029', station_id: 'REG-01', service_point_label: 'Counter 1', at: '2026-12-11T00:44:00Z' },
      { ticket: 'A0030', station_id: 'REG-01', service_point_label: 'Counter 4', at: '2026-12-11T00:46:00Z' },
      { ticket: 'A0027', station_id: 'REG-01', service_point_label: 'Counter 4', at: '2026-12-11T00:30:00Z' },
    ];
    const cols = seriesColumns(REG, now, recent, { B: { name: { ms: 'Pangkal 2', en: 'Series 2' }, counters: null } });
    expect(cols.map((c) => c.code)).toEqual(['A', 'B', 'C']);
    const [a, b, c] = cols;
    expect(a.nowCalling.map((x) => x.ticket)).toEqual(['A0032', 'A0031']);
    expect(a.recent.map((x) => x.ticket)).toEqual(['A0030', 'A0029', 'A0028']);
    expect(b).toMatchObject({ key: 'REG-01:B', name: { ms: 'Pangkal 2', en: 'Series 2' }, nowCalling: [], recent: [] });
    expect(c).toMatchObject({ name: PANGKAL_3, counters: C_COUNTERS });
    expect(c.nowCalling.map((x) => x.ticket)).toEqual(['C0004']);
  });

  it('learns series names per station and keeps them when a later call has none', () => {
    let catalog = learnSeries({}, [{ ticket: 'C0004', station_id: 'REG-01', series_name: PANGKAL_3, counters: C_COUNTERS }]);
    const same = learnSeries(catalog, [{ ticket: 'C0005', station_id: 'REG-01' }]);
    expect(same).toBe(catalog);
    catalog = learnSeries(catalog, [{ ticket: 'B0001', station_id: 'REG-01' }]);
    expect(catalog['REG-01']).toEqual({
      C: { name: PANGKAL_3, counters: C_COUNTERS },
      B: { name: null, counters: null },
    });
  });
});

describe('TvStore panels', () => {
  const snapshot: DisplaySnapshot = {
    stations: [REG],
    now_calling: [
      { ticket: 'A0031', station_id: 'REG-01', service_point_label: 'Counter 2', series: 'A', series_name: { ms: 'Pangkal 1', en: 'Series 1' }, counters: { ms: 'Kaunter 1–4', en: 'Counters 1–4' }, at: '2026-12-11T00:50:00Z' },
    ],
    recent: [
      { ticket: 'B0017', station_id: 'REG-01', service_point_label: 'Counter 6', series: 'B', at: '2026-12-11T00:45:00Z' },
    ],
    updated_at: '2026-12-11T00:50:30Z',
  };

  it('shows a clinic TV per station', () => {
    const store = new TvStore();
    store.setSnapshot({ stations: [ORT], now_calling: [{ ticket: 'C0002', station_id: 'CLN-ORT', service_point_label: 'Room 3', series: 'C', series_name: PANGKAL_3 }] });
    expect(store.panels().map((p) => p.kind)).toEqual(['station']);
  });

  it('keeps the station column on a registration TV until a series is known', () => {
    const store = new TvStore();
    store.setSnapshot({ stations: [REG], now_calling: [], recent: [] });
    expect(store.panels()).toEqual([expect.objectContaining({ kind: 'station', key: 'REG-01' })]);
  });

  it('splits the registration TV by series and adds a series from a live call and its announcement', () => {
    const store = new TvStore();
    store.setSnapshot(snapshot);
    expect(store.panels().map((p) => p.key)).toEqual(['REG-01:A', 'REG-01:B']);

    // the announcement may come before the call event; the call still gets the series name
    store.apply({
      type: 'display.announce',
      data: { ticket: 'C0004', service_point_label: 'Counter 8', station_id: 'REG-01', series: 'C', series_name: PANGKAL_3, counters: C_COUNTERS },
    } as never);
    store.apply({
      type: 'entry.called',
      data: { entry_id: 'e-9', ticket: 'C0004', station_id: 'REG-01', status: 'CALLED', at: '2026-12-11T00:52:00Z', service_point: { id: 'REG-C8', label: 'Counter 8' } },
    });
    const panels = store.panels();
    expect(panels.map((p) => p.key)).toEqual(['REG-01:A', 'REG-01:B', 'REG-01:C']);
    const c = panels[2];
    expect(c.kind).toBe('series');
    if (c.kind === 'series') {
      expect(c.column.name).toEqual(PANGKAL_3);
      expect(c.column.counters).toEqual(C_COUNTERS);
      expect(c.column.nowCalling[0]).toMatchObject({ ticket: 'C0004', series_name: PANGKAL_3, service_point_label: 'Counter 8' });
    }
  });

  it('keeps three recent calls per series, not per station', () => {
    const store = new TvStore();
    const recent = ['A0001', 'A0002', 'A0003', 'A0004', 'B0001', 'B0002'].map((ticket, i) => ({
      ticket,
      station_id: 'REG-01',
      service_point_label: 'Counter 1',
      at: `2026-12-11T00:${String(10 + i).padStart(2, '0')}:00Z`,
    }));
    store.setSnapshot({ stations: [REG], now_calling: [], recent });
    const byKey = Object.fromEntries(store.panels().map((p) => [p.key, p]));
    const a = byKey['REG-01:A'];
    const b = byKey['REG-01:B'];
    expect(a.kind === 'series' && a.column.recent.map((c) => c.ticket)).toEqual(['A0004', 'A0003', 'A0002']);
    expect(b.kind === 'series' && b.column.recent.map((c) => c.ticket)).toEqual(['B0002', 'B0001']);
  });
});

describe('SeriesColumnComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideTranslations(COMMON_TRANSLATIONS), provideTranslations(TV_TRANSLATIONS)],
    });
  });

  it('shows the series name, counter range, current call and recent calls', async () => {
    const [column] = seriesColumns(
      REG,
      [{ ticket: 'C0004', station_id: 'REG-01', service_point_label: 'Counter 8', series_name: PANGKAL_3, counters: C_COUNTERS, at: '2026-12-11T00:52:00Z' }],
      [{ ticket: 'C0003', station_id: 'REG-01', service_point_label: 'Counter 9', at: '2026-12-11T00:40:00Z' }],
    );
    const fixture = TestBed.createComponent(SeriesColumnComponent);
    fixture.componentRef.setInput('column', column);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="series-column"]')?.getAttribute('data-series')).toBe('C');
    const text = el.textContent ?? '';
    expect(text).toContain('Pangkal 3');
    expect(text).toContain('Kaunter 8–10');
    expect(text).toContain('Series 3 · Counters 8–10');
    expect(text).toContain('C0004');
    expect(text).toContain('Kaunter 8');
    expect(text).toContain('C0003');
  });
});
