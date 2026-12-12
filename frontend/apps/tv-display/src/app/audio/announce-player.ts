import { isPause, PAUSE, Phrase, SHORT_PAUSE, VoiceLang } from './phrase';

/**
 * Plays announcements: pre-recorded clips concatenated with Web Audio (preferred), else the
 * browser's SpeechSynthesis (ms-MY voice for BM, an English voice for EN; BM is skipped when
 * the device has no Malay voice). The audio APIs are injected so the player is testable.
 */

/** public/audio/manifest.json */
export interface AudioManifest {
  version: number;
  /** Which languages are still synthetic placeholders (informational). */
  placeholder?: Partial<Record<VoiceLang, boolean>>;
  /** Chime played before each announcement, relative to the audio folder. */
  chime?: string;
  /** Clip key -> file, relative to the audio folder, per language. */
  clips: Partial<Record<VoiceLang, Record<string, string>>>;
}

export type SayResult = 'clips' | 'speech' | 'skipped';

/** Gaps between clips, in seconds. */
export const WORD_GAP_S = 0.04;
export const SHORT_PAUSE_S = 0.12;
export const PAUSE_S = 0.35;
/** Silence after the chime. */
export const CHIME_GAP_S = 0.25;

export type AudioContextLike = Pick<
  AudioContext,
  'state' | 'currentTime' | 'destination' | 'resume' | 'createBufferSource' | 'decodeAudioData'
>;
export type SpeechLike = Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel'>;

export interface PlayerDeps {
  /** Folder holding manifest.json, resolved against the document base (`/tv/` in production). */
  baseUrl?: string;
  createAudioContext?: () => AudioContextLike | null;
  speech?: SpeechLike | null;
  createUtterance?: (text: string) => SpeechSynthesisUtterance;
  fetch?: (url: string) => Promise<Response>;
}

export class AnnouncePlayer {
  private readonly baseUrl: string;
  private manifestLoad: Promise<AudioManifest | null> | null = null;
  private ctx: AudioContextLike | null | undefined;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly speech: SpeechLike | null;
  private readonly createUtterance: (text: string) => SpeechSynthesisUtterance;
  private readonly fetcher: (url: string) => Promise<Response>;
  private readonly createContext: () => AudioContextLike | null;

  constructor(deps: PlayerDeps = {}) {
    this.baseUrl = deps.baseUrl ?? 'audio/';
    this.speech = deps.speech !== undefined ? deps.speech : defaultSpeech();
    this.createUtterance = deps.createUtterance ?? ((text) => new SpeechSynthesisUtterance(text));
    this.fetcher = deps.fetch ?? ((url) => fetch(url));
    this.createContext = deps.createAudioContext ?? defaultAudioContext;
  }

  /** True when the device can make any sound at all. */
  get supported(): boolean {
    return !!this.context() || !!this.speech;
  }

  /**
   * Whether sound can play without a user gesture: the AudioContext is running (Chrome kiosk
   * with --autoplay-policy=no-user-gesture-required, or after `unlock()`).
   */
  get unlocked(): boolean {
    const ctx = this.context();
    return ctx ? ctx.state === 'running' : false;
  }

  /** Call from a click handler: resumes the AudioContext and primes speech synthesis. */
  async unlock(): Promise<boolean> {
    const ctx = this.context();
    try {
      // An empty utterance inside the gesture lets later speak() calls through.
      this.speech?.speak(this.createUtterance(''));
    } catch {
      // speech synthesis is optional
    }
    if (!ctx) return !!this.speech;
    try {
      await ctx.resume();
    } catch {
      return false;
    }
    return ctx.state === 'running';
  }

  loadManifest(): Promise<AudioManifest | null> {
    if (!this.manifestLoad) {
      this.manifestLoad = this.fetcher(`${this.baseUrl}manifest.json`)
        .then((res) => (res.ok ? (res.json() as Promise<AudioManifest>) : null))
        .catch(() => null)
        .then((manifest) => (manifest && typeof manifest === 'object' && manifest.clips ? manifest : null));
    }
    return this.manifestLoad;
  }

  /** Decodes every clip of the manifest ahead of the first call. */
  async preload(langs: readonly VoiceLang[]): Promise<void> {
    const manifest = await this.loadManifest();
    if (!manifest || !this.context()) return;
    const files = [manifest.chime, ...langs.flatMap((l) => Object.values(manifest.clips[l] ?? {}))];
    await Promise.all(files.filter((f): f is string => !!f).map((f) => this.buffer(f)));
  }

  /** The chime before an announcement; nothing when there is no chime clip. */
  async chime(): Promise<void> {
    const manifest = await this.loadManifest();
    const file = manifest?.chime;
    const buffer = file ? await this.buffer(file) : null;
    if (buffer) await this.sequence([buffer], CHIME_GAP_S);
  }

  /** Says one phrase: clips when every clip of the phrase exists, else speech synthesis. */
  async say(phrase: Phrase): Promise<SayResult> {
    const buffers = await this.clipBuffers(phrase);
    if (buffers) {
      await this.sequence(buffers, 0);
      return 'clips';
    }
    return this.speak(phrase);
  }

  /** Stops speech synthesis (scheduled clips end by themselves within seconds). */
  stop(): void {
    try {
      this.speech?.cancel();
    } catch {
      // ignore
    }
  }

  private async clipBuffers(phrase: Phrase): Promise<(AudioBuffer | number)[] | null> {
    const manifest = await this.loadManifest();
    const files = manifest?.clips[phrase.lang];
    if (!files || !this.context()) return null;
    const loads: Promise<AudioBuffer | null>[] = [];
    for (const key of phrase.clips) {
      if (isPause(key)) continue;
      const file = files[key];
      if (!file) return null;
      loads.push(this.buffer(file));
    }
    const loaded = await Promise.all(loads);
    if (loaded.some((b) => !b)) return null;
    const out: (AudioBuffer | number)[] = [];
    let i = 0;
    for (const key of phrase.clips) {
      if (key === SHORT_PAUSE) out.push(SHORT_PAUSE_S);
      else if (key === PAUSE) out.push(PAUSE_S);
      else out.push(loaded[i++] as AudioBuffer);
    }
    return out;
  }

  /** Schedules buffers back to back (numbers are extra silences); resolves after the last one. */
  private sequence(items: (AudioBuffer | number)[], tail: number): Promise<void> {
    const ctx = this.context();
    if (!ctx) return Promise.resolve();
    let t = ctx.currentTime + 0.05;
    let previousWasClip = false;
    for (const item of items) {
      if (typeof item === 'number') {
        t += item;
        previousWasClip = false;
        continue;
      }
      if (previousWasClip) t += WORD_GAP_S;
      const source = ctx.createBufferSource();
      source.buffer = item;
      source.connect(ctx.destination);
      source.start(t);
      t += item.duration;
      previousWasClip = true;
    }
    t += tail;
    const ms = Math.max(0, (t - ctx.currentTime) * 1000);
    // A timer rather than `onended`: it covers the trailing silence and cannot hang if the
    // context is suspended mid-way.
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private speak(phrase: Phrase): Promise<SayResult> {
    const speech = this.speech;
    if (!speech) return Promise.resolve('skipped');
    const voice = pickVoice(speech, phrase.lang);
    // Without a Malay voice an English voice would mangle BM: skip it (EN still plays).
    if (!voice && phrase.lang === 'ms') return Promise.resolve('skipped');
    return new Promise<SayResult>((resolve) => {
      let done = false;
      const finish = (result: SayResult) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(result);
      };
      const timer = setTimeout(() => finish('speech'), Math.max(6000, phrase.speech.length * 160));
      try {
        const utterance = this.createUtterance(phrase.speech);
        utterance.lang = voice?.lang ?? 'en-GB';
        if (voice) utterance.voice = voice;
        utterance.rate = 0.9;
        utterance.onend = () => finish('speech');
        utterance.onerror = () => finish('skipped');
        speech.speak(utterance);
      } catch {
        finish('skipped');
      }
    });
  }

  private buffer(file: string): Promise<AudioBuffer | null> {
    let load = this.buffers.get(file);
    if (!load) {
      const ctx = this.context();
      load = ctx
        ? this.fetcher(`${this.baseUrl}${file}`)
            .then((res) => (res.ok ? res.arrayBuffer() : null))
            .then((data) => (data ? ctx.decodeAudioData(data) : null))
            .catch(() => null)
        : Promise.resolve(null);
      this.buffers.set(file, load);
    }
    return load;
  }

  private context(): AudioContextLike | null {
    if (this.ctx === undefined) {
      try {
        this.ctx = this.createContext();
      } catch {
        this.ctx = null;
      }
    }
    return this.ctx;
  }
}

/** Malay voice for BM (ms-MY, ms_MY …); for EN prefer en-GB, then en-MY, then any English voice. */
export function pickVoice(speech: SpeechLike, lang: VoiceLang): SpeechSynthesisVoice | undefined {
  let voices: SpeechSynthesisVoice[];
  try {
    voices = speech.getVoices() ?? [];
  } catch {
    voices = [];
  }
  const norm = (v: SpeechSynthesisVoice) => (v.lang ?? '').toLowerCase().replace('_', '-');
  if (lang === 'ms') return voices.find((v) => norm(v).startsWith('ms'));
  return (
    voices.find((v) => norm(v) === 'en-gb') ??
    voices.find((v) => norm(v) === 'en-my') ??
    voices.find((v) => norm(v).startsWith('en'))
  );
}

function defaultAudioContext(): AudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

function defaultSpeech(): SpeechLike | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}
