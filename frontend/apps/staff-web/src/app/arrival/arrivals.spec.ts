import { QueueEntryView } from '@hqs/api';
import { arrivalCounts, arrivalRows } from './arrivals';

function entry(ticket: string, extra: Partial<QueueEntryView> = {}): QueueEntryView {
  return { entry_id: `e-${ticket}`, ticket, status: 'WAITING', eligible: true, ...extra };
}

describe('arrivalRows', () => {
  it('lists arrived first by latest arrival, then the rest by appointment', () => {
    const rows = arrivalRows([
      entry('A0001', { appointment_at: '2026-12-11T01:30:00Z' }),
      entry('A0002', { arrived_at: '2026-12-11T00:40:00Z' }),
      entry('A0003'),
      entry('A0004', { appointment_at: '2026-12-11T00:30:00Z' }),
      entry('C0001', { arrived_at: '2026-12-11T00:52:00Z', status: 'CALLED' }),
    ]);
    expect(rows.map((e) => e.ticket)).toEqual(['C0001', 'A0002', 'A0004', 'A0001', 'A0003']);
  });

  it('adds entries completed on this screen once and drops cancelled or transferred ones', () => {
    const done = entry('A0005', { status: 'DONE', arrived_at: '2026-12-11T00:10:00Z' });
    const rows = arrivalRows(
      [entry('A0006', { status: 'CANCELLED' }), entry('A0007', { status: 'TRANSFERRED' }), entry('A0008')],
      [done, { ...done }],
    );
    expect(rows.map((e) => e.ticket)).toEqual(['A0005', 'A0008']);
  });

  it('breaks ties by ticket so the order is stable', () => {
    const at = '2026-12-11T00:40:00Z';
    const rows = arrivalRows([entry('B0002', { arrived_at: at }), entry('B0001', { arrived_at: at })]);
    expect(rows.map((e) => e.ticket)).toEqual(['B0001', 'B0002']);
  });
});

describe('arrivalCounts', () => {
  it('counts arrived and not-yet-arrived rows', () => {
    expect(arrivalCounts([entry('A1', { arrived_at: '2026-12-11T00:40:00Z' }), entry('A2'), entry('A3')])).toEqual({
      arrived: 1,
      pending: 2,
    });
  });
});
