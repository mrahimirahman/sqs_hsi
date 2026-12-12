import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { TV_CONFIG } from '../tv-config';
import { Announcement } from '../tv.store';
import { AnnouncementQueue, QueueItem } from './announcement-queue';
import { AnnouncePlayer } from './announce-player';
import { buildPhrases, Phrase, VoiceLang } from './phrase';

/** localStorage key remembering the sound choice of this TV: `on` | `off`. */
export const SOUND_STORAGE_KEY = 'hqs.tv.sound';
/** Silence between the BM and the EN phrase. */
export const LANG_GAP_MS = 500;

export const ANNOUNCE_PLAYER = new InjectionToken<AnnouncePlayer>('ANNOUNCE_PLAYER', {
  providedIn: 'root',
  factory: () => new AnnouncePlayer(),
});

/** What the footer shows while a phrase plays. */
export interface SpokenLine {
  lang: VoiceLang;
  display: Phrase['display'];
  recall: boolean;
  /** Changes for every phrase so the footer can re-render. */
  seq: number;
}

interface Item extends QueueItem {
  phrases: Phrase[];
}

/**
 * Voice announcer of the waiting-area TV (SCR-14, REQ-25): on every `display.announce` it
 * queues a chime and the call in BM then EN, one announcement at a time, skipping calls older
 * than 60 s and saying recalls twice. Browsers block sound until a user gesture, so unless the
 * kiosk runs with an autoplay policy the TV shows a one-time "Hidupkan bunyi" button.
 */
@Injectable()
export class Announcer {
  private readonly config = inject(TV_CONFIG);
  private readonly player = inject(ANNOUNCE_PLAYER);

  /** Sound is on for this TV (setting allows it and the device can play). */
  readonly enabled = signal(false);
  /** The "Hidupkan bunyi / Enable sound" overlay is needed. */
  readonly needsGesture = signal(false);
  /** The phrase being spoken, for the footer. */
  readonly speaking = signal<SpokenLine | null>(null);

  readonly langs: VoiceLang[] = this.config.voice?.length ? this.config.voice : ['ms', 'en'];
  private readonly queue = new AnnouncementQueue<Item>((item, round) => this.play(item, round));
  private lastSeq = 0;
  private lineSeq = 0;

  /** Decides whether sound is on and whether the TV must ask for a click. */
  init(): void {
    if (this.config.audio === 'off' || !this.player.supported) return;
    if (this.config.audio !== 'on' && readChoice() === 'off') return;
    this.enabled.set(true);
    void this.player.loadManifest();
    if (this.player.unlocked) {
      void this.player.preload(this.langs);
    } else {
      this.needsGesture.set(true);
    }
  }

  /** The overlay button (a user gesture): unlock audio and remember the choice. */
  async enableSound(): Promise<void> {
    writeChoice('on');
    this.needsGesture.set(false);
    this.enabled.set(true);
    await this.player.unlock();
    void this.player.preload(this.langs);
  }

  /** "Tanpa bunyi": keep this TV silent and do not ask again. */
  keepMuted(): void {
    writeChoice('off');
    this.needsGesture.set(false);
    this.enabled.set(false);
    this.queue.clear();
    this.player.stop();
  }

  /** Queue an announcement from the store (once per `seq`). */
  announce(announcement: Announcement | null): void {
    if (!announcement || announcement.seq <= this.lastSeq) return;
    this.lastSeq = announcement.seq;
    if (!this.enabled() || this.needsGesture()) return;
    const at = announcement.at ? Date.parse(announcement.at) : NaN;
    this.queue.enqueue({
      key: `${announcement.ticket}|${announcement.service_point_label ?? ''}`,
      // the server's call time on this TV's clock (offset from the heartbeat), so a TV whose clock runs ahead or
      // behind the server neither drops fresh calls as stale nor replays old ones
      at: Number.isNaN(at) ? announcement.receivedAt : Math.min(at + (announcement.clockOffsetMs ?? 0), Date.now()),
      receivedAt: announcement.receivedAt,
      recall: !!announcement.recall,
      phrases: buildPhrases(announcement, this.langs),
    });
  }

  stop(): void {
    this.queue.clear();
    this.player.stop();
    this.speaking.set(null);
  }

  private async play(item: Item, round: number): Promise<void> {
    if (!this.enabled()) return;
    try {
      await this.player.chime();
      let first = true;
      for (const phrase of item.phrases) {
        if (!this.enabled()) return;
        if (!first) await delay(LANG_GAP_MS);
        first = false;
        this.speaking.set({
          lang: phrase.lang,
          display: phrase.display,
          recall: !!item.recall || round > 0,
          seq: ++this.lineSeq,
        });
        await this.player.say(phrase);
      }
    } finally {
      this.speaking.set(null);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readChoice(): string | null {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeChoice(value: 'on' | 'off'): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, value);
  } catch {
    // private window or blocked storage: the choice just is not remembered
  }
}
