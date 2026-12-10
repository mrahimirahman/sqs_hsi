import { StationQueueView } from '@hqs/api';
import { StationQueueStore } from './queue.store';

const snapshot: StationQueueView = {
  station: { id: 'CLN-ORT', name: 'Klinik Ortopedik', type: 'CLINIC', status: 'OPEN' },
  counts: { waiting: 2, called: 0, done: 4, no_show: 0, priority: 1 },
  entries: [
    {
      entry_id: 'e-1',
      ticket: 'P0001',
      status: 'WAITING',
      eligible: true,
      category: 'ELDERLY',
      call_count: 0,
      waiting_min: 12,
      patient: { name: 'Aminah binti Ali', age: 68, sex: 'F', mrn: 'HSI10255' },
    },
    {
      entry_id: 'e-2',
      ticket: 'A0002',
      status: 'WAITING',
      eligible: true,
      category: 'STANDARD',
      call_count: 0,
      waiting_min: 5,
    },
  ],
  now_calling: [],
  updated_at: '2026-12-06T01:00:00Z',
};

describe('StationQueueStore', () => {
  let store: StationQueueStore;

  beforeEach(() => {
    store = new StationQueueStore();
  });

  it('folds the API-S01 view', () => {
    expect(store.loaded()).toBe(false);
    store.setView(snapshot);
    expect(store.stationName()).toBe('Klinik Ortopedik');
    expect(store.entries()).toHaveLength(2);
    expect(store.currentAt('ORT-R3')).toBeNull();
  });

  it('folds entry.called into the current entry and the counts without a refresh', () => {
    store.setView(snapshot);
    const result = store.apply({
      id: '12',
      type: 'entry.called',
      data: {
        entry_id: 'e-1',
        ticket: 'P0001',
        station_id: 'CLN-ORT',
        status: 'CALLED',
        call_count: 1,
        at: '2026-12-06T01:05:00Z',
        service_point: { id: 'ORT-R3', label: 'Room 3' },
      },
    });
    expect(result).toBeUndefined();
    const current = store.currentAt('ORT-R3');
    expect(current?.ticket).toBe('P0001');
    expect(current?.status).toBe('CALLED');
    expect(current?.call_count).toBe(1);
    expect(current?.service_point?.label).toBe('Room 3');
    expect(store.counts()).toMatchObject({ waiting: 1, called: 1, no_show: 0, priority: 1, done: 4 });
    expect(store.currentAt('ORT-R1')).toBeNull();
  });

  it('asks for a refresh on queue.updated and for events about unknown rows', () => {
    store.setView(snapshot);
    expect(
      store.apply({ type: 'queue.updated', data: { station_id: 'CLN-ORT', waiting: 7, at: 'x' } }),
    ).toBe('refresh');
    expect(store.counts().waiting).toBe(7);
    expect(
      store.apply({
        type: 'entry.called',
        data: { entry_id: 'e-99', ticket: 'A0099', station_id: 'CLN-ORT', status: 'CALLED', at: 'x' },
      }),
    ).toBe('refresh');
  });

  it('moves a completed entry out of the list and into recentDone', () => {
    store.setView(snapshot);
    store.apply({
      type: 'entry.called',
      data: { entry_id: 'e-2', ticket: 'A0002', station_id: 'CLN-ORT', status: 'CALLED', call_count: 1, at: 'x', service_point: { id: 'ORT-R3', label: 'Room 3' } },
    });
    store.apply({
      type: 'entry.done',
      data: { entry_id: 'e-2', ticket: 'A0002', station_id: 'CLN-ORT', status: 'DONE', at: 'y' },
    });
    expect(store.entries().map((e) => e.ticket)).toEqual(['P0001']);
    expect(store.recentDone()[0]?.ticket).toBe('A0002');
    expect(store.counts()).toMatchObject({ done: 5, called: 0 });
    expect(store.currentAt('ORT-R3')).toBeNull();
  });

  it('patches the pharmacy stage and the station status', () => {
    store.setView(snapshot);
    store.apply({
      type: 'pharmacy.stage_changed',
      data: { entry_id: 'e-1', ticket: 'P0001', station_id: 'PHM-OP', status: 'WAITING', at: 'x', stage: 'READY' },
    });
    expect(store.entries()[0].pharmacy_stage).toBe('READY');
    store.apply({
      type: 'station.status',
      data: { station_id: 'CLN-ORT', status: 'PAUSED', occupancy: 0.9, virtual_hold: true },
    });
    expect(store.station()?.status).toBe('PAUSED');
    expect(store.station()?.virtual_hold).toBe(true);
  });
});
