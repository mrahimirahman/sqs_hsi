/**
 * Phrase builder of the TV announcer (SCR-14, REQ-25): turns a call (ticket + service point
 * label) into the clip keys to play and the text to show or to speak, per language.
 *
 *   ms: "Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8."
 *   en: "Number C, 0, 0, 0, 2. Please go to Counter 8."
 *
 * Clip keys are language neutral (`number`, `letter-c`, `num-8` …); the manifest maps them to
 * files per language (public/audio/manifest.json). Pure functions, no I/O.
 */

export type VoiceLang = 'ms' | 'en';

/** Short silence between the characters of a ticket ("C, 0, 0, 0, 2"). */
export const SHORT_PAUSE = '_short';
/** Sentence break ("… 0, 2. Sila ke …"). */
export const PAUSE = '_pause';

export interface AnnounceInput {
  ticket: string;
  service_point_label?: string | null;
}

/** What one language says, as clips, as speech-synthesis text and as footer text. */
export interface Phrase {
  lang: VoiceLang;
  /** Clip keys in order, with `SHORT_PAUSE` / `PAUSE` markers. */
  clips: string[];
  /** Text for `SpeechSynthesisUtterance` when a clip is missing. */
  speech: string;
  /** Footer text while this phrase plays: "Nombor" "C0002" "Sila ke" "Kaunter 8". */
  display: { lead: string; ticket: string; verb: string; place: string };
}

const WORDS: Record<VoiceLang, { lead: string; verb: string; room: string; counter: string }> = {
  ms: { lead: 'Nombor', verb: 'Sila ke', room: 'Bilik', counter: 'Kaunter' },
  en: { lead: 'Number', verb: 'Please go to', room: 'Room', counter: 'Counter' },
};

const PLACE = /^(room|bilik|counter|kaunter)\s*[-:#]?\s*(.+)$/i;

/** Every clip key the announcer can ask for (except free `place:` keys). */
export const CLIP_KEYS: readonly string[] = [
  'number',
  'go-to',
  'room',
  'counter',
  ...'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => `letter-${c}`),
  ...Array.from({ length: 21 }, (_, n) => `num-${n}`),
  ...[30, 40, 50, 60, 70, 80, 90].map((n) => `num-${n}`),
];

/** Clips of a whole number: 0–20 as one word, 21–99 as tens + ones, larger digit by digit. */
export function numberClips(n: number): string[] {
  if (!Number.isInteger(n) || n < 0) return [];
  if (n <= 20) return [`num-${n}`];
  if (n < 100) {
    const ones = n % 10;
    return ones ? [`num-${n - ones}`, `num-${ones}`] : [`num-${n}`];
  }
  return String(n)
    .split('')
    .map((d) => `num-${d}`);
}

/** Clips of a ticket read character by character: "C0002" → letter-c, num-0, num-0, num-0, num-2. */
export function ticketClips(ticket: string): string[] {
  const out: string[] = [];
  for (const ch of ticketChars(ticket)) {
    if (out.length) out.push(SHORT_PAUSE);
    out.push(/\d/.test(ch) ? `num-${ch}` : `letter-${ch.toLowerCase()}`);
  }
  return out;
}

/**
 * Clips and text of the place. "Counter 8" / "Kaunter 8" → counter + 8, "Room 3A" → room + 3 + A.
 * Any other label becomes one `place:<label>` key, which the manifest may map to a recording
 * (e.g. a clinic or pharmacy window); otherwise that language falls back to speech synthesis.
 */
export function placeOf(
  label: string | null | undefined,
  lang: VoiceLang,
): { clips: string[]; text: string } {
  const text = (label ?? '').trim();
  if (!text) return { clips: [], text: '' };
  const match = PLACE.exec(text);
  if (match) {
    const kind = /^(room|bilik)$/i.test(match[1]) ? 'room' : 'counter';
    const rest = match[2].trim();
    const parts = rest.match(/\d+|[A-Za-z]/g) ?? [];
    if (parts.length && parts.join('') === rest.replace(/[\s-]/g, '')) {
      const clips = [kind];
      for (const part of parts) {
        clips.push(...(/\d/.test(part) ? numberClips(Number(part)) : [`letter-${part.toLowerCase()}`]));
      }
      return { clips, text: `${WORDS[lang][kind]} ${rest}` };
    }
  }
  return { clips: [`place:${text}`], text };
}

/** The phrase of one call in one language. */
export function buildPhrase(input: AnnounceInput, lang: VoiceLang): Phrase {
  const words = WORDS[lang];
  const chars = ticketChars(input.ticket);
  const ticket = chars.join('');
  const place = placeOf(input.service_point_label, lang);
  const clips = ['number', SHORT_PAUSE, ...ticketClips(ticket)];
  let speech = `${words.lead} ${chars.join(', ')}.`;
  if (place.clips.length) {
    clips.push(PAUSE, 'go-to', ...place.clips);
    speech += ` ${words.verb} ${place.text}.`;
  }
  return {
    lang,
    clips,
    speech,
    display: { lead: words.lead, ticket, verb: place.text ? words.verb : '', place: place.text },
  };
}

/** Phrases in the configured order (BM then EN by default). */
export function buildPhrases(input: AnnounceInput, langs: readonly VoiceLang[]): Phrase[] {
  return langs.map((lang) => buildPhrase(input, lang));
}

/** Whether a key is a pause marker rather than a clip. */
export function isPause(key: string): boolean {
  return key === SHORT_PAUSE || key === PAUSE;
}

function ticketChars(ticket: string): string[] {
  return (ticket ?? '').toUpperCase().match(/[A-Z0-9]/g) ?? [];
}
