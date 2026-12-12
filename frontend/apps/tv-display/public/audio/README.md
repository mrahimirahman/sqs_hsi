# TV announcement clips (SCR-14 audio)

The waiting-area TV calls every number aloud, BM then EN, after a chime:

> *(chime)* "Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8." / "Number C, 0, 0, 0, 2. Please go to Counter 8."

It builds each sentence by playing short clips back to back with Web Audio. If a clip that a
sentence needs is missing, that sentence is spoken by the browser voice instead
(SpeechSynthesis). For BM that needs a Malay (`ms-MY`) voice. If the device has none, BM is
skipped and only EN plays.

## THE CLIPS IN THIS FOLDER ARE PLACEHOLDERS

They were made with Windows SAPI (`frontend/tools/tv-audio/generate-placeholders.ps1`):

- **EN**: an English text-to-speech voice. Usable for testing, but robotic.
- **BM**: an *English* voice reading phonetic spellings ("Nom bor", "See lah kuh"). They are
  only there to show the flow working. **They must not go live.**

`manifest.json` has `"placeholder": {"ms": true, "en": true}` until real recordings are in.

## What HSI must record

There are 59 files: one chime and 58 clips per language. Use the same speaker for all clips of
a language, at the same distance and level. Each clip should be a single word or phrase, said
calmly and clearly (the speech rate for elderly patients), with no silence before or after it
(trim to about 20 ms).

| File (in `ms/` and `en/`) | BM (`ms/`) says | EN (`en/`) says |
|---|---|---|
| `number.wav` | Nombor | Number |
| `go-to.wav` | Sila ke | Please go to |
| `room.wav` | Bilik | Room |
| `counter.wav` | Kaunter | Counter |
| `letter-a.wav` … `letter-z.wav` (26) | the letter name, as Malaysians say it (A, Bi, Si …) | the letter name (A, B, C …) |
| `num-0.wav` | kosong | zero |
| `num-1.wav` … `num-9.wav` | satu, dua, tiga, empat, lima, enam, tujuh, lapan, sembilan | one … nine |
| `num-10.wav` … `num-19.wav` | sepuluh, sebelas, dua belas … sembilan belas | ten … nineteen |
| `num-20.wav` | dua puluh | twenty |
| `num-30.wav` … `num-90.wav` (7) | tiga puluh … sembilan puluh | thirty … ninety |
| `../chime.wav` (one, shared) | the chime before each call (about 1 s) | |

The ticket digits use `num-0` … `num-9`. Room and counter numbers use `num-0` … `num-20`, and
21–99 are built from tens and ones ("dua puluh" + "satu"). Larger numbers are read digit by
digit.

**Optional: other places.** If a service point label is not "Room/Bilik n" or "Counter/Kaunter
n" (for example "Farmasi Utama"), the announcer asks for the key `place:<label>`. Add it to
`manifest.json` under `ms` and `en`, for example `"place:Farmasi Utama": "ms/farmasi-utama.wav"`.
If that key is missing, that sentence is spoken by the browser voice.

## How to replace the clips

1. Record and edit: mono, 16–48 kHz. Normalise all clips to the same loudness (about -16
   LUFS) and trim the silence.
2. Format: WAV (PCM), MP3 or OGG all work (Chrome decodes all three). MP3 at 48–64 kbit/s
   keeps the folder small. If you change the extension, update the paths in `manifest.json`.
3. Replace the files in `frontend/apps/tv-display/public/audio/{ms,en}/` and set
   `"placeholder"` to `false` for that language.
4. Rebuild and deploy the TV app. The service worker caches `/audio/**` (`ngsw-config.json`),
   so TVs keep the clips when the network drops (NFR-09). A TV picks up new clips when the app
   updates.
5. Check the result. Open the TV, call a ticket from the staff app, and listen. Then delete one
   clip on a test build: that language should fall back to the browser voice.

To regenerate the placeholders (Windows, needs Python 3; ffmpeg is optional):
`powershell -ExecutionPolicy Bypass -File frontend/tools/tv-audio/generate-placeholders.ps1`.
The placeholder texts are in `frontend/tools/tv-audio/clips.json`.

## TV settings

| URL parameter | Effect |
|---|---|
| `?audio=off` | No sound on this TV (for example, a screen in a zone with its own PA). |
| `?audio=on` | Sound on, even if "Teruskan tanpa bunyi" was clicked earlier on this TV. |
| `?voice=both` (default) | BM then EN. |
| `?voice=ms` / `?voice=en` | One language only. |
| `?voice=en,ms` | EN first, then BM. |

Each TV announces only the stations of its own device (`?device=tv-n`). The four approved audio
zones therefore map to TV devices, and each zone hears only its own calls.

## Autoplay: kiosk Chrome

Browsers block sound until someone clicks the page. Without a click, the TV shows a one-time
**"Hidupkan bunyi / Enable sound"** button. The choice is remembered in `localStorage`
(`hqs.tv.sound`), but Chrome can still ask again after a restart. To avoid the click, start
Chrome in kiosk mode with:

```
chrome.exe --kiosk --autoplay-policy=no-user-gesture-required "https://<host>/tv/?device=tv-1&key=..."
```

With that flag, sound works from the first call and the button never shows.

## Behaviour

- A call plays as: chime, then BM, then EN. Announcements queue and never overlap.
- A call older than 60 s when its turn comes is skipped (for example, after a reconnect
  replays old events). This relies on the TV clock being NTP-synchronised (NFR-18).
- A recall (`entry.recalled`) is announced twice.
- While a sentence plays, the footer turns amber and shows that sentence.
- `prefers-reduced-motion` stops the speaker-icon pulse and the slide-in. The audio itself is
  not affected.
