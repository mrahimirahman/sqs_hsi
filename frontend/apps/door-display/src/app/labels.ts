import { inject, Injectable } from '@angular/core';
import {
  COMMON_TRANSLATIONS,
  I18nService,
  Lang,
  LANGS,
  Translations,
} from '@hqs/i18n';
import { DOOR_TRANSLATIONS } from './door.translations';

type Params = Record<string, string | number | null | undefined>;

/**
 * Bilingual labels for a public screen: the primary language is the UI language (BM by default)
 * and the secondary one is the other language, shown smaller underneath. Also localises the
 * service-point labels of the seed ("Room 3" -> "Bilik 3", "Counter 1" -> "Kaunter 1").
 */
@Injectable({ providedIn: 'root' })
export class DoorLabels {
  private readonly i18n = inject(I18nService);
  private readonly dictionaries = merge([COMMON_TRANSLATIONS, DOOR_TRANSLATIONS]);

  /** Current UI language. */
  lang(): Lang {
    return this.i18n.lang();
  }

  /** The language shown second. */
  other(): Lang {
    return this.i18n.lang() === 'ms' ? 'en' : 'ms';
  }

  primary(key: string, params?: Params): string {
    return this.lookup(this.lang(), key, params);
  }

  secondary(key: string, params?: Params): string {
    return this.lookup(this.other(), key, params);
  }

  /** Service-point label in the primary language ("Bilik 3"). */
  room(label: string | null | undefined): string {
    return localiseRoom(label, this.lang(), this.dictionaries);
  }

  /** The same label in the other language, or '' when it would read the same. */
  roomSecondary(label: string | null | undefined): string {
    const primary = this.room(label);
    const secondary = localiseRoom(label, this.other(), this.dictionaries);
    return secondary === primary ? '' : secondary;
  }

  /** Station name in the given language from a `{ms, en}` map. */
  pick(
    names: Partial<Record<string, string>> | null | undefined,
    lang: Lang,
    fallback = '',
  ): string {
    return names?.[lang] ?? fallback;
  }

  private lookup(lang: Lang, key: string, params?: Params): string {
    const text = this.dictionaries[lang][key] ?? this.dictionaries.ms[key] ?? key;
    return params ? interpolate(text, params) : text;
  }
}

const ROOM_PATTERNS: { pattern: RegExp; key: string }[] = [
  { pattern: /^(?:room|bilik)\s+(.+)$/i, key: 'door.room' },
  { pattern: /^(?:counter|kaunter)\s+(.+)$/i, key: 'door.counter' },
];

/** "Room 3" / "Bilik 3" / "Counter 1" in the requested language; other labels pass through. */
export function localiseRoom(
  label: string | null | undefined,
  lang: Lang,
  dictionaries: Translations,
): string {
  const text = (label ?? '').trim();
  if (!text) return '';
  for (const { pattern, key } of ROOM_PATTERNS) {
    const match = pattern.exec(text);
    if (match) {
      const template = dictionaries[lang][key] ?? dictionaries.ms[key] ?? '{n}';
      return interpolate(template, { n: match[1] });
    }
  }
  return text;
}

function merge(all: Translations[]): Translations {
  const out: Translations = { ms: {}, en: {} };
  for (const t of all) {
    for (const lang of LANGS) Object.assign(out[lang], t[lang]);
  }
  return out;
}

function interpolate(text: string, params: Params): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}
