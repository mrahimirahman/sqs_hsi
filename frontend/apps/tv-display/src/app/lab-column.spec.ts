import { DisplaySnapshot } from '@hqs/api';
import { resolveTvConfig } from './tv-config';
import { TvStore } from './tv.store';

/** The blood lab TV (`?device=tv-lab&key=dev-tv-lab`, V16 seed) uses the ordinary per-station column. */
const labSnapshot: DisplaySnapshot = {
  stations: [{ id: 'LAB-01', name: 'Makmal darah', type: 'LAB' }],
  now_calling: [
    {
      ticket: 'A0201',
      station_id: 'LAB-01',
      station_name: { ms: 'Makmal darah', en: 'Blood lab' },
      service_point_label: 'Counter 2',
      priority: false,
      at: '2026-12-11T00:40:00Z',
    },
  ],
  recent: [
    { ticket: 'A0199', station_id: 'LAB-01', service_point_label: 'Counter 1', at: '2026-12-11T00:38:00Z' },
    { ticket: 'A0198', station_id: 'LAB-01', service_point_label: 'Counter 4', at: '2026-12-11T00:35:00Z' },
  ],
  updated_at: '2026-12-11T00:40:05Z',
};

describe('TV at the blood lab (tv-lab)', () => {
  it('shows one LAB-01 column with the counter now calling and the recent calls', () => {
    const store = new TvStore();
    store.setSnapshot(labSnapshot);
    const columns = store.columns();
    expect(columns).toHaveLength(1);
    expect(columns[0].station.id).toBe('LAB-01');
    expect(columns[0].nowCalling.map((c) => [c.ticket, c.service_point_label])).toEqual([['A0201', 'Counter 2']]);
    expect(columns[0].recent.map((c) => c.ticket)).toEqual(['A0199', 'A0198']);
  });

  it('takes the lab device and key from the query string', () => {
    const config = resolveTvConfig('?device=tv-lab&key=dev-tv-lab');
    expect(config.deviceId).toBe('tv-lab');
    expect(config.deviceKey).toBe('dev-tv-lab');
  });
});
