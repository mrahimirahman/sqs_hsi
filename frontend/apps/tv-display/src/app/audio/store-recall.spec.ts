import { TvStore } from '../tv.store';

const entry = (type: string, at: string) => ({
  type,
  data: {
    entry_id: 'e1',
    ticket: 'C0002',
    station_id: 'REG',
    status: 'CALLED',
    at,
    service_point: { id: 'sp8', label: 'Counter 8' },
  },
});
const announce = { type: 'display.announce', data: { ticket: 'C0002', service_point_label: 'Counter 8', station_id: 'REG' } };

describe('TvStore announcement call details', () => {
  it('marks an announcement after entry.recalled as a recall with the call time', () => {
    const store = new TvStore();
    store.apply(entry('entry.called', '2026-12-11T01:00:00Z'));
    store.apply(announce);
    expect(store.announcement()).toMatchObject({ recall: false, at: '2026-12-11T01:00:00Z' });
    store.apply(entry('entry.recalled', '2026-12-11T01:02:00Z'));
    store.apply(announce);
    expect(store.announcement()).toMatchObject({ recall: true, at: '2026-12-11T01:02:00Z', seq: 2 });
  });

  it('announces without call details when no entry event came first', () => {
    const store = new TvStore();
    store.apply(announce);
    expect(store.announcement()).toMatchObject({ ticket: 'C0002', recall: false, at: undefined });
  });
});
