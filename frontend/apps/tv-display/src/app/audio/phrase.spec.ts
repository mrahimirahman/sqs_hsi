import { buildPhrase, buildPhrases, CLIP_KEYS, numberClips, PAUSE, placeOf, SHORT_PAUSE, ticketClips } from './phrase';

const S = SHORT_PAUSE;

describe('phrase builder', () => {
  it('reads a counter call in BM: "Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8."', () => {
    const phrase = buildPhrase({ ticket: 'C0002', service_point_label: 'Counter 8' }, 'ms');
    expect(phrase.clips).toEqual([
      'number', S, 'letter-c', S, 'num-0', S, 'num-0', S, 'num-0', S, 'num-2',
      PAUSE, 'go-to', 'counter', 'num-8',
    ]);
    expect(phrase.speech).toBe('Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8.');
    expect(phrase.display).toEqual({ lead: 'Nombor', ticket: 'C0002', verb: 'Sila ke', place: 'Kaunter 8' });
  });

  it('reads the same call in EN with the same clip keys', () => {
    const phrase = buildPhrase({ ticket: 'C0002', service_point_label: 'Kaunter 8' }, 'en');
    expect(phrase.speech).toBe('Number C, 0, 0, 0, 2. Please go to Counter 8.');
    expect(phrase.clips.slice(-3)).toEqual(['go-to', 'counter', 'num-8']);
    expect(phrase.display.place).toBe('Counter 8');
  });

  it('uses the room clip for rooms and bilik labels', () => {
    expect(buildPhrase({ ticket: 'A0005', service_point_label: 'Room 3' }, 'ms').speech).toBe(
      'Nombor A, 0, 0, 0, 5. Sila ke Bilik 3.',
    );
    expect(placeOf('Bilik 12', 'en')).toEqual({ clips: ['room', 'num-12'], text: 'Room 12' });
    expect(placeOf('Room 3A', 'ms')).toEqual({ clips: ['room', 'num-3', 'letter-a'], text: 'Bilik 3A' });
  });

  it('turns any other label into a place: key (recordable or spoken)', () => {
    expect(placeOf('Farmasi Utama', 'ms')).toEqual({ clips: ['place:Farmasi Utama'], text: 'Farmasi Utama' });
    expect(placeOf('', 'en')).toEqual({ clips: [], text: '' });
  });

  it('omits "please go to" when the call has no service point label', () => {
    const phrase = buildPhrase({ ticket: 'B0010', service_point_label: '' }, 'en');
    expect(phrase.clips).not.toContain('go-to');
    expect(phrase.speech).toBe('Number B, 0, 0, 1, 0.');
  });

  it('composes numbers from 0–20 and tens clips', () => {
    expect(numberClips(8)).toEqual(['num-8']);
    expect(numberClips(20)).toEqual(['num-20']);
    expect(numberClips(21)).toEqual(['num-20', 'num-1']);
    expect(numberClips(40)).toEqual(['num-40']);
    expect(numberClips(105)).toEqual(['num-1', 'num-0', 'num-5']);
  });

  it('reads ticket characters one by one, ignoring separators', () => {
    expect(ticketClips('p-01')).toEqual(['letter-p', S, 'num-0', S, 'num-1']);
  });

  it('builds phrases in the configured order', () => {
    const input = { ticket: 'C0002', service_point_label: 'Counter 8' };
    expect(buildPhrases(input, ['ms', 'en']).map((p) => p.lang)).toEqual(['ms', 'en']);
    expect(buildPhrases(input, ['en']).map((p) => p.lang)).toEqual(['en']);
  });

  it('only asks for clips listed in CLIP_KEYS for standard calls', () => {
    const keys = buildPhrase({ ticket: 'Z9876', service_point_label: 'Counter 19' }, 'ms').clips;
    for (const key of keys.filter((k) => !k.startsWith('_'))) expect(CLIP_KEYS).toContain(key);
  });
});
