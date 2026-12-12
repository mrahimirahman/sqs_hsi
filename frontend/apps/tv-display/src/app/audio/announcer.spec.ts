import { TestBed } from '@angular/core/testing';
import { TV_CONFIG, TvConfig } from '../tv-config';
import { Announcement } from '../tv.store';
import { AnnouncePlayer } from './announce-player';
import { ANNOUNCE_PLAYER, Announcer, SOUND_STORAGE_KEY } from './announcer';
import { Phrase } from './phrase';

const config: TvConfig = {
  apiBase: '/api',
  deviceId: 'tv-1',
  deviceKey: 'k',
  pollIntervalMs: 5000,
};

function fakePlayer(unlocked = true) {
  const said: string[] = [];
  const player = {
    supported: true,
    unlocked,
    loadManifest: vi.fn(async () => null),
    preload: vi.fn(async () => undefined),
    unlock: vi.fn(async () => true),
    chime: vi.fn(async () => void said.push('chime')),
    say: vi.fn(async (p: Phrase) => {
      said.push(p.speech);
      return 'clips' as const;
    }),
    stop: vi.fn(),
  };
  return { player, said };
}

function setup(overrides: Partial<TvConfig> = {}, unlocked = true) {
  const fake = fakePlayer(unlocked);
  TestBed.configureTestingModule({
    providers: [
      Announcer,
      { provide: TV_CONFIG, useValue: { ...config, ...overrides } },
      { provide: ANNOUNCE_PLAYER, useValue: fake.player as unknown as AnnouncePlayer },
    ],
  });
  const announcer = TestBed.inject(Announcer);
  announcer.init();
  return { announcer, ...fake };
}

let seq = 0;
const announcement = (extra: Partial<Announcement> = {}): Announcement => ({
  ticket: 'C0002',
  service_point_label: 'Counter 8',
  seq: ++seq,
  receivedAt: Date.now(),
  ...extra,
});

/** Lets the queue run to completion (the player resolves at once; real gaps are short). */
const settle = (ms = 2500) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Announcer', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
  });

  it('still announces a fresh call when the TV clock runs ahead of the server', async () => {
    const { announcer, said } = setup();
    // TV is 5 minutes ahead: the call happened "now" on the server, which is 5 minutes ago on this TV
    const serverNow = new Date(Date.now() - 5 * 60_000).toISOString();
    announcer.announce(announcement({ at: serverNow, clockOffsetMs: 5 * 60_000 }));
    await settle();
    expect(said[0]).toBe('chime');
  });

  it('says chime, BM then EN for a call', async () => {
    const { announcer, said } = setup();
    announcer.announce(announcement());
    await settle(800);
    expect(said).toEqual([
      'chime',
      'Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8.',
      'Number C, 0, 0, 0, 2. Please go to Counter 8.',
    ]);
  });

  it('follows the language setting', async () => {
    const { announcer, said } = setup({ voice: ['en'] });
    announcer.announce(announcement());
    await settle(200);
    expect(said).toEqual(['chime', 'Number C, 0, 0, 0, 2. Please go to Counter 8.']);
  });

  it('says a recall twice', async () => {
    const { announcer, said } = setup({ voice: ['ms'] });
    announcer.announce(announcement({ recall: true }));
    await settle(1500);
    expect(said.filter((s) => s === 'chime')).toHaveLength(2);
    expect(said.filter((s) => s.startsWith('Nombor'))).toHaveLength(2);
  });

  it('stays silent with ?audio=off', async () => {
    const { announcer, said } = setup({ audio: 'off' });
    expect(announcer.enabled()).toBe(false);
    announcer.announce(announcement());
    await settle(100);
    expect(said).toEqual([]);
  });

  it('asks for a click when autoplay is blocked, then remembers the choice', async () => {
    const { announcer, player, said } = setup({}, false);
    expect(announcer.needsGesture()).toBe(true);
    announcer.announce(announcement());
    await settle(50);
    expect(said).toEqual([]);
    await announcer.enableSound();
    expect(player.unlock).toHaveBeenCalled();
    expect(announcer.needsGesture()).toBe(false);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe('on');
  });

  it('"continue without sound" mutes and is remembered', () => {
    const first = setup({}, false);
    first.announcer.keepMuted();
    expect(first.announcer.enabled()).toBe(false);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe('off');
    TestBed.resetTestingModule();
    const second = setup({}, false);
    expect(second.announcer.enabled()).toBe(false);
    expect(second.announcer.needsGesture()).toBe(false);
  });

  it('shows the spoken line while speaking', async () => {
    const { announcer, player } = setup({ voice: ['ms'] });
    let seen: unknown = null;
    player.say.mockImplementation(async () => {
      seen = announcer.speaking();
      return 'clips';
    });
    announcer.announce(announcement());
    await settle(100);
    expect(seen).toMatchObject({
      lang: 'ms',
      display: { lead: 'Nombor', ticket: 'C0002', verb: 'Sila ke', place: 'Kaunter 8' },
    });
    expect(announcer.speaking()).toBeNull();
  });

  it('ignores an announcement it already handled (same seq)', async () => {
    const { announcer, said } = setup({ voice: ['en'] });
    const a = announcement();
    announcer.announce(a);
    announcer.announce(a);
    await settle(1500);
    expect(said.filter((s) => s === 'chime')).toHaveLength(1);
  });
});
