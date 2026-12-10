# @hqs/i18n

Tiny translation layer: `I18nService` (a `lang` signal, `t(key, params)`, `pick({ms,en})`, time formatting),
the impure `t` pipe and `provideTranslations({ms, en})` so each app registers its own strings.
Bahasa Melayu is the default; the choice is persisted in `localStorage` under `hqs.lang`.
