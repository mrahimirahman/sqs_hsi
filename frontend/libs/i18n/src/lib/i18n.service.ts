import {
  computed,
  inject,
  Injectable,
  InjectionToken,
  makeEnvironmentProviders,
  signal,
} from '@angular/core';

/** Languages the UI can render. Only `ms` and `en` have dictionaries in the skeleton. */
export type Lang = 'ms' | 'en';

export const LANGS: readonly Lang[] = ['ms', 'en'];

/** A flat dictionary for one language: key -> text with optional `{param}` placeholders. */
export type Dictionary = Record<string, string>;

/** Dictionaries for every supported language. */
export type Translations = Record<Lang, Dictionary>;

/** Multi-provider: each app (and the lib itself) contributes a `Translations` object. */
export const I18N_TRANSLATIONS = new InjectionToken<Translations[]>(
  'I18N_TRANSLATIONS',
);

const STORAGE_KEY = 'hqs.lang';
const TIME_ZONE = 'Asia/Kuala_Lumpur';

/**
 * Tiny translation service: a `lang` signal, a `t()` lookup with `{param}` interpolation and a
 * few locale helpers. Bahasa Melayu is the default; the choice is remembered in localStorage.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly dictionaries = merge(
    inject(I18N_TRANSLATIONS, { optional: true }) ?? [],
  );

  readonly lang = signal<Lang>(readStoredLang());

  /** BCP 47 tag for `Intl` formatters. */
  readonly locale = computed(() => (this.lang() === 'ms' ? 'ms-MY' : 'en-MY'));

  setLang(lang: Lang): void {
    this.lang.set(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // storage may be unavailable (private mode, kiosk lockdown); the signal still works
    }
  }

  toggle(): void {
    this.setLang(this.lang() === 'ms' ? 'en' : 'ms');
  }

  /** Translate `key` in the current language; unknown keys come back unchanged so they are visible. */
  readonly t = (
    key: string,
    params?: Record<string, string | number | null | undefined>,
  ): string => {
    const text =
      this.dictionaries[this.lang()][key] ?? this.dictionaries.ms[key] ?? key;
    return params ? interpolate(text, params) : text;
  };

  /** Pick the current language from a `{ms, en}` map such as `station_name`. */
  pick(
    names: Partial<Record<string, string>> | null | undefined,
    fallback = '',
  ): string {
    if (!names) return fallback;
    return names[this.lang()] ?? names['ms'] ?? names['en'] ?? fallback;
  }

  /** `HH:mm` in Malaysian time, or an empty string for a missing value. */
  formatTime(iso: string | null | undefined): string {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(this.locale(), {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: TIME_ZONE,
    }).format(date);
  }

  /** Long date, e.g. "Isnin, 6 Disember 2026". */
  formatDate(date: Date): string {
    return new Intl.DateTimeFormat(this.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: TIME_ZONE,
    }).format(date);
  }
}

/** Register translations for an application or feature. */
export function provideTranslations(translations: Translations) {
  return makeEnvironmentProviders([
    { provide: I18N_TRANSLATIONS, useValue: translations, multi: true },
  ]);
}

function merge(all: Translations[]): Translations {
  const out: Translations = { ms: {}, en: {} };
  for (const t of all) {
    for (const lang of LANGS) Object.assign(out[lang], t[lang]);
  }
  return out;
}

function interpolate(
  text: string,
  params: Record<string, string | number | null | undefined>,
): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}

function readStoredLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'en' ? 'en' : 'ms';
  } catch {
    return 'ms';
  }
}
