# Stitch prompts — SQS HSI reskin (week 1, kick-off 11 Dec 2026)

> **Note:** Mandarin and Tamil were removed from scope on 11 Dec 2026 (user decision); the product supports BM and EN only, so ignore the 中文 and தமிழ் tiles below and in the mockups.

Prompts for Google Stitch (stitch.withgoogle.com) to redesign the look and feel of the queue system screens. The flows, data and BM copy are the ones already built and tested (docs/spec/06, test report 11 Dec 2026); only the skin changes. Paste **block A** once as the project description, then one **screen prompt** per generation (Stitch does one screen at a time; keep the style paragraph at the top of every prompt so screens match). Reference screenshots of the current build are in `docs/test-reports/2026-12-11-phone-self-payment/shots/` — upload the matching one with the prompt and say "keep this layout and content, apply the new style".

Stitch settings before starting: **Mobile** mode for the patient app, **Web** mode for kiosk, TV, door and staff screens. In the theme panel set primary `#0F766E`, background `#F6F8F7`, font *Plus Jakarta Sans*, roundness *large*. Turn on Experimental mode for higher fidelity.

---

## A. Project description (paste once, and at the top of every screen prompt)

```
Design system for "SQS HSI", the patient queue system of Hospital Sultan Ismail, a Malaysian government hospital. Audience: patients of all ages including the elderly, counter staff, doctors and pharmacists. Mood: calm, clinical, trustworthy, warm; not playful, no stock photos, no illustrations of people.

Colours: primary teal #0F766E (buttons, live indicators), deep navy #0B1F33 (dark headers, TV and door backgrounds), background #F6F8F7, surface white #FFFFFF, ink #10283A, muted text #5B6B78, lines #D7DFE2, attention amber #F59E0B on #FEF3C7, success #16A34A, danger #B42318. Queue series ("Pangkal") badges: A teal #0F766E, B indigo #4F46E5, C gold #B45309 (C is the priority series for the elderly, OKU, pensioners and blood donors).

Type: Plus Jakarta Sans for all text; queue numbers in Sora ExtraBold, very large, tabular figures. Body text never below 16 px on phones and 24 px on kiosks and displays. Contrast at least 4.5:1. Touch targets at least 48 px on phones and 64 px on the kiosk.

Shape: cards with 16 px radius and a 1 px #D7DFE2 border, no heavy shadows; chips as pills; one primary button per screen, full width on phones. Language: Bahasa Melayu first with a BM | EN toggle top right; keep the BM copy exactly as given. Never show a full patient name: names are masked like "R******** A** M****". Hospital logo is a placeholder square top left.

Feel: modern, friendly and interactive. Every screen is a responsive installable web app (PWA): phone 360–430 px, tablet 768–1024 px and desktop 1280+ layouts of the same screen; safe-area padding, sticky primary action at the bottom on phones, side rail on desktop. Show the interactive states: pressed and loading buttons with a spinner, skeleton placeholders while data loads, inline validation, toasts ("Nombor giliran dikemas kini"), a live "Langsung" indicator that turns amber "Mod terhad" when offline, an "Pasang aplikasi" install banner and an "Versi baharu tersedia · Muat semula" bar. Queue numbers animate when they change (slide up), the "your turn" screen pulses gently. Motion is short (150–250 ms), respects reduced motion. Dark mode variant for TV and door displays only.
```

---

## B. Patient phone (Mobile mode, 390 × 844)

### P1 · Daftar masuk — identify (route /daftar, from the poster QR)
```
[paste block A]
Screen: patient phone, "Daftar masuk" step 1, reached by scanning a poster QR at the registration hall.
Top row: small text "Hospital Sultan Ismail · Daftar masuk" and a BM | EN segmented toggle.
One card: heading "Daftar masuk", hint "Masukkan nombor MRN atau nombor kad pengenalan anda.", a two-option segmented control "MRN" | "No. kad pengenalan" (MRN selected), one large input with placeholder "cth. HSI10270", numeric keyboard hint, then a full-width primary button "Cari".
Below the card, a muted line "Tiada temujanji hari ini? Sila ke kaunter pendaftaran."
Include an error state variant: red text under the input "Tiada temujanji hari ini untuk nombor ini. Semak nombor anda atau ke kaunter."
```

### P2 · Daftar masuk — appointment found
```
[paste block A]
Screen: patient phone, "Daftar masuk" step 2 after a successful lookup.
Top row as before. Card: muted label "Lokasi pendaftaran", heading "Dewan pendaftaran utama", masked name "R******** A** M****" in bold, label "Temujanji hari ini" with one row "07:40 PG · Klinik Perubatan", a series line with a gold badge "C" and text "Pangkal 3 · Kaunter 8–10", a checkbox "Saya layak sebagai: Penderma darah", a muted note "Bayaran pendaftaran dibuat di telefon ini melalui iPayment. Nombor giliran dikeluarkan selepas bayaran diterima.", primary button "Daftar masuk & bayar", secondary outlined button "Cari nombor lain".
Variant: already checked in — note "Anda sudah mendaftar hari ini." and the primary button reads "Lihat giliran saya".
```

### P3 · Penjejak — waiting
```
[paste block A]
Screen: patient phone queue tracker while waiting.
Navy header: "Hospital Sultan Ismail · Giliran saya", BM | EN toggle, caption "Nombor giliran anda", the number "C0004" huge in white, a small green dot with "Langsung".
Card: heading "Sedang menunggu di Klinik Perubatan", two stat tiles side by side: "1" with caption "di depan" and "~15 min" with caption "anggaran menunggu"; a teal line "Sedang dipanggil: C0002"; an amber note "Tunggu di kafe; notifikasi bila tinggal 5".
Card "Perjalanan anda": vertical steps "Kaunter pendaftaran · Selesai 07:31", "Klinik Perubatan · Pergi sekarang" (active, teal), "Farmasi Pesakit Luar · Selepas doktor" (muted).
Full-width primary button "Hidupkan notifikasi (percuma)". Footer muted: "Link ini tamat 11:59 malam".
```

### P4 · Penjejak — your turn
```
[paste block A]
Screen: patient phone, the moment the number is called. Whole screen teal #0F766E background with white text.
Top: "Giliran anda sekarang". Centre: number "C0004" enormous, then "Sila ke Bilik 3 · Klinik Perubatan" in 24 px. A white full-width button "Saya dalam perjalanan" and a text link "Lihat perjalanan". Subtle pulsing ring behind the number, no confetti.
```

### P5 · Lawatan selesai
```
[paste block A]
Screen: patient phone after the visit. Navy header with "C0004" small and a chip "Selesai".
Card: heading "Lawatan selesai", line "Terima kasih kerana berkunjung ke Hospital Sultan Ismail.", stat "Jumlah 48 minit", a journey summary of three steps with times.
Card: "Bagaimana lawatan anda hari ini?" with five large tappable faces or numbers 1–5, hint "1 = tidak puas hati · 5 = sangat puas hati", after tapping show "Terima kasih atas maklum balas anda."
Footer: "Link ini tamat 11:59 malam".
```

---

## C. Kiosk (Web mode, portrait 768 × 1024, touch, no hover)

### K1 · Selamat datang
```
[paste block A]
Screen: self-service kiosk, portrait 768 × 1024, large touch targets, no mouse hover.
Top band navy with the hospital placeholder logo and "Hospital Sultan Ismail · Dewan pendaftaran utama", time "07:52".
Centre: "Selamat datang" 48 px, subline "Pilih bahasa", four equal language tiles "Bahasa Melayu", "English", "中文", "தமிழ்".
Below: three big action tiles with icons: "Imbas QR temujanji", "Masukkan MyKad", "Taip nombor MRN". Footer: "Perlukan bantuan? Tekan butang bantuan" with a small amber help button.
```

### K2 · Masukkan MRN
```
[paste block A]
Screen: kiosk, portrait. Same top band. Heading "Masukkan nombor MRN", a large input showing "HSI1027|", an on-screen keypad of 0–9 plus A–Z in a compact grid with 72 px keys, "Padam" and "Cari" (primary) keys. Left bottom "Kembali". A muted hint "Nombor MRN ada pada kad temujanji anda".
```

### K3 · Pengesahan
```
[paste block A]
Screen: kiosk, portrait, identity confirmation. Heading "Selamat datang, R******** A** M****" (masked). Card rows: "Temujanji hari ini · 07:40 PG · Klinik Perubatan", series row with a gold "C" badge "Pangkal 3 · Kaunter 8–10", chip "OKU", a checkbox tile "Penderma darah (bawa kad)". A note "Bayaran pendaftaran RM1.00 dibuat di kiosk ini melalui iPayment." Primary 72 px button "Daftar masuk & bayar", secondary "Batal".
```

### K4 · Bayaran
```
[paste block A]
Screen: kiosk payment. Heading "Bayar RM 1.00", a centred DuitNow-style QR 360 px with caption "Imbas dengan aplikasi bank atau e-dompet anda", a spinner line "Menunggu bayaran… 14:32 lagi", below it "Bayaran disahkan oleh iPayment (Kerajaan Persekutuan)". Secondary button "Batal · bayar di kaunter". Keep the QR high contrast on white.
```

### K5 · Tiket dikeluarkan
```
[paste block A]
Screen: kiosk ticket screen, printed slip preview on the left and instructions on the right.
Slip (white card 360 × 600): hospital name, "Nombor giliran anda", number "C0004" huge, "Pangkal 3 · Kaunter 8–10" with the gold C badge, date and time "11 Dis 2026 · 07:52", journey list "1. Klinik Perubatan 2. Farmasi Pesakit Luar", a tracker QR 160 px with "Imbas untuk jejak giliran di telefon", a chip "Resit R2026-000123 · dibayar melalui iPayment".
Right: "Sila ambil tiket anda", steps with icons, a big primary button "Selesai", small text "Skrin kembali ke mula dalam 20 saat".
```

---

## D. Displays (Web mode, TV 1920 × 1080, door 1280 × 800; viewed from 3–8 m)

### T1 · TV ruang menunggu
```
[paste block A]
Screen: waiting-area TV 1920 × 1080, navy background, read from 6 metres, no small text.
Left 60%: "Sedang dipanggil" label, then the current call: number "C0004" at 240 px with an arrow to "Kaunter 8", below it the previous two calls at 120 px "B0017 → Kaunter 6", "A0031 → Kaunter 2", each with its series badge.
Right 40%: three columns headed "Pangkal 1", "Pangkal 2", "Pangkal 3" with the last four numbers called in each, newest highlighted.
Top bar: hospital placeholder logo, "Dewan pendaftaran utama", clock "07:52", a small "Langsung" dot. Bottom ticker in amber: "Sila dengar nombor anda dipanggil · Please listen for your number".
```

### D1 · Paparan pintu bilik
```
[paste block A]
Screen: door display 1280 × 800 beside a clinic room, navy background.
Top: "Bilik 3 · Klinik Perubatan", chip "Buka" in green. Centre: "Sila masuk" and the number "C0004" at 200 px. Bottom: "Seterusnya" with "C0005 · C0006" at 64 px. Variant: free state showing "Sila tunggu" and an empty dash; variant "Rehat" with an amber chip.
```

---

## E. Staff console (Web mode, 1440 × 900, mouse and USB scanner)

### S1 · Panel panggilan
```
[paste block A]
Screen: staff web console call panel for "Klinik Ortopedik · Bilik 3", light theme, dense but calm.
Left icon rail 72 px: Panggilan (active), Ketibaan, Farmasi, Tetapan; bottom: user "drsiti · CLINIC", "Log keluar".
Header: station name, chips "Buka", "6 menunggu", "Hanya yang tiba" toggle.
Main: a big primary button "Panggil seterusnya" (64 px) with the next number preview "Seterusnya: P0024"; a "Sedang dilayan" card with number "A0023", category chip, wait "12 min", actions "Selesai" (primary), "Panggil semula", "Langkau", "Tidak hadir", "Pindah".
Below: queue table with columns Nombor, Kategori (chip), Kehadiran ("Tiba 07:52" green or "Belum tiba" muted), Menunggu, Langkah; rows alternate subtly; a priority row shows a gold C badge.
```

### S2 · Ketibaan (clinic counter scanner)
```
[paste block A]
Screen: staff console "Ketibaan" page for "Klinik Ortopedik". One large focused input "Imbas QR slip atau taip nombor tiket" with a scanner icon, hint "Pengimbas menaip dan menekan Enter". Below: result card for the last scan: number "A0023", "Tiba 07:52", masked name, "Kedudukan: 3 di depan", green check; a list "Ketibaan hari ini" with time, number, first/second scan note. Right: small stats "Tiba 14 · Belum tiba 6".
```

### S3 · Konsol farmasi
```
[paste block A]
Screen: pharmacy console "Farmasi Pesakit Luar", kanban of four columns "Saringan", "Penyediaan", "Sedia", "Dipanggil" with number cards (number, elapsed time, chip for priority); card actions "Mula sediakan", "Tanda sedia". Top right: four counter tiles "Kaunter 1–4" each with a "Panggil" button and the number being served. A muted TAT line "TAT purata 18 min".
```

### S4 · Tetapan giliran
```
[paste block A]
Screen: settings page (ADMIN) with tabs "Siri tiket", "Peraturan siri", "Kaunter", "Kategori keutamaan", "Semak", "Lokasi & aliran". Show the "Siri tiket" tab: a table of series A, B, C with name ("Pangkal 1/2/3"), counters ("Kaunter 1–4", "5–7", "8–10"), digits, ordering ("Berwajaran" / "FIFO"), active toggle, and an "Tambah siri" button. Right side: a "Semak" panel where typing an MRN shows which series the patient would get. Calm admin density, 14–16 px text.
```

---

## G. Responsive, PWA and interaction prompts (one per app, after the screens are chosen)

### R1 · Responsive set for the tracker (P3)
```
[paste block A]
Show the tracker screen P3 at three widths side by side: phone 390 px, tablet 820 px (two columns: header and stats left, journey right), desktop 1280 px (centred 720 px column with the number in a left sticky panel). Same content and copy; the primary button is sticky at the bottom on the phone only.
```

### R2 · Staff console on a tablet (S1)
```
[paste block A]
Show the call panel S1 at 1024 px (tablet landscape) and 768 px (portrait): the icon rail becomes a bottom tab bar on portrait, the queue table becomes stacked cards with the number, category chip and arrival time, and "Panggil seterusnya" stays visible as a sticky bar.
```

### I1 · PWA and connection states (patient)
```
[paste block A]
Four small phone states of the tracker: (1) an install banner at the bottom "Pasang aplikasi Giliran HSI untuk notifikasi" with "Pasang" and "Nanti"; (2) a top bar "Versi baharu tersedia · Muat semula"; (3) offline: the "Langsung" dot turns amber with "Mod terhad · menyegar setiap 10 saat"; (4) skeleton placeholders of the stats tiles and journey list while loading.
```

### I2 · Interaction moments
```
[paste block A]
A storyboard of four phone frames showing the number change animation on the tracker ("1 di depan" sliding to "0 di depan" then the teal "your turn" takeover), a toast "Nombor giliran dikemas kini", a pressed primary button with spinner "Mencari…", and the feedback faces 1–5 with the chosen one enlarged.
```

## F. Tips

- Generate P3 first; once its header and number style look right, reuse that result as the image reference for every other screen.
- Ask Stitch for "3 variants" only on P1/K1/T1; pick one direction, then keep it.
- Export to Figma when a set is approved; the Angular theme tokens (`--hqs-*` in `frontend/libs/ui`) are then updated from the Figma values, not from Stitch code.
- Keep the BM strings exactly; Stitch sometimes "corrects" them to English.
