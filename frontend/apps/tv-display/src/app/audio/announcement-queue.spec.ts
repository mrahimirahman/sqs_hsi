import { AnnouncementQueue, QueueItem } from './announcement-queue';

interface Deferred {
  resolve: () => void;
}

/** A player whose announcements finish only when the test says so. */
function controlledPlayer() {
  const log: string[] = [];
  const pending: Deferred[] = [];
  let active = 0;
  let maxActive = 0;
  const play = (item: QueueItem, round: number) =>
    new Promise<void>((resolve) => {
      active++;
      maxActive = Math.max(maxActive, active);
      log.push(`${item.key}#${round}`);
      pending.push({
        resolve: () => {
          active--;
          resolve();
        },
      });
    });
  return { play, log, pending, maxActive: () => maxActive };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('AnnouncementQueue', () => {
  let now = 1_000_000;
  const options = { now: () => now, wait: () => Promise.resolve() };
  const item = (key: string, extra: Partial<QueueItem> = {}): QueueItem => ({
    key,
    at: now,
    receivedAt: now,
    ...extra,
  });

  beforeEach(() => (now = 1_000_000));

  it('plays one announcement at a time, in order', async () => {
    const player = controlledPlayer();
    const queue = new AnnouncementQueue(player.play, options);
    queue.enqueue(item('A1'));
    queue.enqueue(item('A2'));
    queue.enqueue(item('A3'));
    await flush();
    expect(player.log).toEqual(['A1#0']);
    player.pending.shift()?.resolve();
    await flush();
    expect(player.log).toEqual(['A1#0', 'A2#0']);
    player.pending.shift()?.resolve();
    await flush();
    player.pending.shift()?.resolve();
    await queue.whenIdle();
    expect(player.log).toEqual(['A1#0', 'A2#0', 'A3#0']);
    expect(player.maxActive()).toBe(1);
    expect(queue.busy).toBe(false);
  });

  it('skips announcements that went stale (older than 60 s) while waiting', async () => {
    const player = controlledPlayer();
    const skipped: string[] = [];
    const queue = new AnnouncementQueue(player.play, {
      ...options,
      onSkip: (i, reason) => skipped.push(`${i.key}:${reason}`),
    });
    queue.enqueue(item('A1'));
    queue.enqueue(item('A2'));
    await flush();
    now += 61_000;
    queue.enqueue(item('A3'));
    player.pending.shift()?.resolve();
    await flush();
    player.pending.shift()?.resolve();
    await queue.whenIdle();
    expect(player.log).toEqual(['A1#0', 'A3#0']);
    expect(skipped).toEqual(['A2:stale']);
  });

  it('skips a call whose server time is already older than 60 s (replayed event)', async () => {
    const player = controlledPlayer();
    const queue = new AnnouncementQueue(player.play, options);
    queue.enqueue(item('OLD', { at: now - 90_000 }));
    await queue.whenIdle();
    expect(player.log).toEqual([]);
  });

  it('repeats a recall once', async () => {
    const played: string[] = [];
    const queue = new AnnouncementQueue(async (i: QueueItem, round) => {
      played.push(`${i.key}#${round}`);
    }, options);
    queue.enqueue(item('C2', { recall: true }));
    queue.enqueue(item('C3'));
    await queue.whenIdle();
    expect(played).toEqual(['C2#0', 'C2#1', 'C3#0']);
  });

  it('keeps one copy of a call queued twice; a recall upgrades it', async () => {
    const player = controlledPlayer();
    const queue = new AnnouncementQueue(player.play, options);
    queue.enqueue(item('A1'));
    queue.enqueue(item('A2'));
    queue.enqueue(item('A2', { recall: true }));
    expect(queue.size).toBe(1);
    await flush();
    for (let i = 0; i < 3; i++) {
      player.pending.shift()?.resolve();
      await flush();
    }
    await queue.whenIdle();
    expect(player.log).toEqual(['A1#0', 'A2#0', 'A2#1']);
  });

  it('waits the gap between announcements and keeps going after a failure', async () => {
    const waits: number[] = [];
    const played: string[] = [];
    const queue = new AnnouncementQueue(
      async (i: QueueItem) => {
        played.push(i.key);
        if (i.key === 'BAD') throw new Error('decode failed');
      },
      { ...options, gapMs: 800, wait: async (ms) => void waits.push(ms) },
    );
    queue.enqueue(item('BAD'));
    queue.enqueue(item('OK'));
    await queue.whenIdle();
    expect(played).toEqual(['BAD', 'OK']);
    expect(waits).toEqual([800]);
  });
});
