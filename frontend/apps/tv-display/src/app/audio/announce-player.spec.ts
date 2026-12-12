import { AnnouncePlayer, AudioContextLike, AudioManifest, pickVoice, SpeechLike } from './announce-player';
import { buildPhrase } from './phrase';

const manifest = (clips: Record<string, string>, extra: Partial<AudioManifest> = {}): AudioManifest => ({
  version: 1,
  chime: 'chime.wav',
  clips: { ms: clips, en: clips },
  ...extra,
});

const ALL = Object.fromEntries(
  [
    'number', 'go-to', 'room', 'counter', 'letter-c', 'letter-a',
    ...Array.from({ length: 21 }, (_, n) => `num-${n}`),
  ].map((k) => [k, `x/${k}.wav`]),
);

interface Started {
  file: string;
  when: number;
}

function mockAudio(state: AudioContextState = 'running') {
  const started: Started[] = [];
  const ctx = {
    state,
    currentTime: 0,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => {
      const file = new TextDecoder().decode(data);
      return { duration: 0.001, file } as unknown as AudioBuffer;
    }),
    createBufferSource: vi.fn(() => {
      const node = {
        buffer: null as (AudioBuffer & { file?: string }) | null,
        connect: vi.fn(),
        start: (when: number) => started.push({ file: node.buffer?.file ?? '?', when }),
      };
      return node as unknown as AudioBufferSourceNode;
    }),
  };
  return { ctx: ctx as unknown as AudioContextLike & { state: AudioContextState }, started, raw: ctx };
}

function mockFetch(m: AudioManifest | null, missing: string[] = []) {
  return vi.fn(async (url: string) => {
    if (url.endsWith('manifest.json')) {
      return { ok: !!m, json: async () => m } as Response;
    }
    const file = url.replace(/^audio\//, '');
    if (missing.includes(file)) return { ok: false } as Response;
    return { ok: true, arrayBuffer: async () => new TextEncoder().encode(file).buffer } as Response;
  });
}

function mockSpeech(voices: Partial<SpeechSynthesisVoice>[]) {
  const spoken: { text: string; lang: string }[] = [];
  const speech: SpeechLike = {
    getVoices: () => voices as SpeechSynthesisVoice[],
    cancel: vi.fn(),
    speak: (u: SpeechSynthesisUtterance) => {
      spoken.push({ text: u.text, lang: u.lang });
      setTimeout(() => u.onend?.({} as SpeechSynthesisEvent), 0);
    },
  };
  const createUtterance = (text: string) => ({ text }) as SpeechSynthesisUtterance;
  return { speech, spoken, createUtterance };
}

const call = { ticket: 'C0002', service_point_label: 'Counter 8' };

describe('AnnouncePlayer', () => {
  it('concatenates the clips of a phrase with Web Audio, in order and without overlap', async () => {
    const audio = mockAudio();
    const player = new AnnouncePlayer({
      createAudioContext: () => audio.ctx,
      speech: null,
      fetch: mockFetch(manifest(ALL)),
    });
    expect(await player.say(buildPhrase(call, 'ms'))).toBe('clips');
    expect(audio.started.map((s) => s.file)).toEqual([
      'x/number.wav', 'x/letter-c.wav', 'x/num-0.wav', 'x/num-0.wav', 'x/num-0.wav', 'x/num-2.wav',
      'x/go-to.wav', 'x/counter.wav', 'x/num-8.wav',
    ]);
    const times = audio.started.map((s) => s.when);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeGreaterThan(times[i - 1]);
  });

  it('plays the chime from the manifest', async () => {
    const audio = mockAudio();
    const player = new AnnouncePlayer({ createAudioContext: () => audio.ctx, speech: null, fetch: mockFetch(manifest(ALL)) });
    await player.chime();
    expect(audio.started.map((s) => s.file)).toEqual(['chime.wav']);
  });

  it('falls back to speech synthesis (ms-MY) when a clip is missing', async () => {
    const audio = mockAudio();
    const tts = mockSpeech([{ lang: 'ms-MY', name: 'Malay' }, { lang: 'en-GB', name: 'British' }]);
    const player = new AnnouncePlayer({
      createAudioContext: () => audio.ctx,
      fetch: mockFetch(manifest(ALL), ['x/num-8.wav']),
      ...tts,
    });
    expect(await player.say(buildPhrase(call, 'ms'))).toBe('speech');
    expect(audio.started).toEqual([]);
    expect(tts.spoken).toEqual([{ text: 'Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8.', lang: 'ms-MY' }]);
  });

  it('skips BM but speaks EN when there are no clips and no Malay voice', async () => {
    const tts = mockSpeech([{ lang: 'en-US', name: 'US' }]);
    const player = new AnnouncePlayer({ createAudioContext: () => null, fetch: mockFetch(null), ...tts });
    expect(await player.say(buildPhrase(call, 'ms'))).toBe('skipped');
    expect(await player.say(buildPhrase(call, 'en'))).toBe('speech');
    expect(tts.spoken).toEqual([{ text: 'Number C, 0, 0, 0, 2. Please go to Counter 8.', lang: 'en-US' }]);
  });

  it('unlocks a suspended AudioContext from the overlay click', async () => {
    const audio = mockAudio('suspended');
    const tts = mockSpeech([]);
    const player = new AnnouncePlayer({ createAudioContext: () => audio.ctx, fetch: mockFetch(manifest(ALL)), ...tts });
    expect(player.unlocked).toBe(false);
    expect(await player.unlock()).toBe(true);
    expect(audio.raw.resume).toHaveBeenCalled();
    expect(player.unlocked).toBe(true);
  });

  it('is unsupported without Web Audio and speech synthesis', () => {
    const player = new AnnouncePlayer({ createAudioContext: () => null, speech: null, fetch: mockFetch(null) });
    expect(player.supported).toBe(false);
  });

  it('picks a Malay voice for BM and prefers en-GB for EN', () => {
    const tts = mockSpeech([{ lang: 'en-US' }, { lang: 'ms_MY' }, { lang: 'en-GB' }]);
    expect(pickVoice(tts.speech, 'ms')?.lang).toBe('ms_MY');
    expect(pickVoice(tts.speech, 'en')?.lang).toBe('en-GB');
  });
});
