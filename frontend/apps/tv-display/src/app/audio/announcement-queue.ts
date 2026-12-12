/**
 * Sequential announcement queue: one announcement at a time (never overlapping), stale ones
 * skipped, recalls played twice. Generic over the item and the player so it is unit-testable
 * without audio APIs.
 */

/** Announcements whose call is older than this when their turn comes are dropped. */
export const STALE_MS = 60_000;
/** Silence between two announcements, and between a recall and its repeat. */
export const GAP_MS = 800;

export interface QueueItem {
  /** Identity for de-duplication (ticket + place). */
  key: string;
  /** Epoch ms of the call (server `at`, else when the TV received it). */
  at: number;
  /** Epoch ms the TV received the event. */
  receivedAt: number;
  /** A recall is announced twice. */
  recall?: boolean;
}

export interface QueueOptions {
  staleMs?: number;
  gapMs?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  onSkip?: (item: QueueItem, reason: 'stale' | 'duplicate') => void;
}

export class AnnouncementQueue<T extends QueueItem> {
  private readonly pending: T[] = [];
  private running = false;
  private readonly staleMs: number;
  private readonly gapMs: number;
  private readonly now: () => number;
  private readonly wait: (ms: number) => Promise<void>;
  private idle: Promise<void> = Promise.resolve();

  /** `play(item, round)` resolves when the announcement finished; round is 0, then 1 for a recall's repeat. */
  constructor(
    private readonly play: (item: T, round: number) => Promise<void>,
    private readonly options: QueueOptions = {},
  ) {
    this.staleMs = options.staleMs ?? STALE_MS;
    this.gapMs = options.gapMs ?? GAP_MS;
    this.now = options.now ?? (() => Date.now());
    this.wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  /** Number of announcements waiting (not counting the one playing). */
  get size(): number {
    return this.pending.length;
  }

  get busy(): boolean {
    return this.running;
  }

  /** Resolves once the queue has drained. */
  whenIdle(): Promise<void> {
    return this.idle;
  }

  enqueue(item: T): void {
    const twin = this.pending.find((p) => p.key === item.key);
    if (twin) {
      // The same call twice in the queue (e.g. a replayed event): keep one, recall wins.
      if (item.recall) twin.recall = true;
      this.options.onSkip?.(item, 'duplicate');
      return;
    }
    this.pending.push(item);
    if (!this.running) this.idle = this.drain();
  }

  clear(): void {
    this.pending.length = 0;
  }

  private isStale(item: T): boolean {
    const now = this.now();
    return now - item.at > this.staleMs || now - item.receivedAt > this.staleMs;
  }

  private async drain(): Promise<void> {
    this.running = true;
    let first = true;
    try {
      while (this.pending.length) {
        const item = this.pending.shift() as T;
        if (this.isStale(item)) {
          this.options.onSkip?.(item, 'stale');
          continue;
        }
        if (!first) await this.wait(this.gapMs);
        first = false;
        await this.safePlay(item, 0);
        if (item.recall) {
          await this.wait(this.gapMs);
          await this.safePlay(item, 1);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async safePlay(item: T, round: number): Promise<void> {
    try {
      await this.play(item, round);
    } catch {
      // A failed announcement must not block the ones behind it.
    }
  }
}
