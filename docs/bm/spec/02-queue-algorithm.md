# 02 · Algoritma Giliran

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** kelayakan, susunan, hold virtual queue, pencetus *5 lagi*, pemasaan call/recall/skip/no-show, anggaran masa menunggu, penomboran tiket, dan semua pemalar giliran dan pemasaan. Keadaan ditakrifkan dalam [01-domain-model.md](01-domain-model.md) §3.2; peraturan perjalanan dalam [03-journey-rules.md](03-journey-rules.md).

## 1. Pemalar

Ditakrifkan sekali di sini; dirujuk mengikut nama di tempat lain. Semuanya boleh dikonfigurasi bagi setiap fasiliti kecuali dinyatakan sebaliknya; nilai lalai di bawah.

| Pemalar | Lalai | Maksud |
|---|---|---|
| `WEIGHT_STANDARD` | 1.0 | Pemberat kategori STANDARD dan kategori tanpa keutamaan klinik (§8.5) |
| `WEIGHT_PRIORITY` | 2.0 | Pemberat kategori dengan keutamaan klinik (ELDERLY, OKU, PREGNANT secara lalai, §8.5); masa menunggu dikira dua kali ganda |
| `MAX_CALLS` | 3 | Percubaan panggilan (panggilan pertama + recall atau skip) sebelum entri menjadi NO_SHOW |
| `CALL_TIMEOUT_MIN` | 3 | Minit selepas panggilan tanpa serve-start sebelum skrin staf menggesa *Recall / Skip*; tiada perubahan keadaan secara automatik |
| `FIVE_LEFT_THRESHOLD` | 5 | Bilangan entri layak di hadapan yang mencetuskan notifikasi FIVE_LEFT |
| `HOLD_ON` | 0.90 | Tahap kepenuhan pada atau melebihi nilai ini entri maya ditahan (hold) |
| `HOLD_OFF` | 0.85 | Tahap kepenuhan di bawah nilai ini entri yang ditahan dilepaskan (release) (histeresis) |
| `MAX_HOLD_MIN` | 20 | Tempoh paling lama entri maya kekal ditahan sebelum dilepaskan tanpa mengira tahap kepenuhan (keadilan) |
| `CHECK_IN_WINDOW_MIN` | 60 | Minit sebelum temujanji pertama apabila daftar masuk sendiri dan kiosk dibuka (boleh ditindih bagi setiap stesen) |
| `ESTIMATE_ALPHA` | 0.3 | Faktor pelicinan EWMA untuk masa servis |
| `ESTIMATE_WINDOW` | 20 | Bilangan entri terkini yang telah dilayani yang menyuap EWMA |
| `PROJECTION_TICK_SEC` | 30 | Selang masa projeksi susunan Redis dikira semula walaupun tanpa event |

## 2. Kelayakan

Entri di stesen *S* adalah **layak** untuk call-next apabila semua syarat berikut dipenuhi:

1. `status` = WAITING, dan JourneyStep-nya adalah READY atau ACTIVE (kebergantungan dipenuhi, [03](03-journey-rules.md)).
2. Bagi stesen PHARMACY: `pharmacy_stage` = READY (REQ-16).
3. `held` = false (lihat §4), atau `presence` = PHYSICAL.
4. Stesen tersebut OPEN.
5. Jika titik servis yang memanggil mempunyai siri yang ditetapkan, siri entri mestilah salah satu daripadanya (§8.4).
6. Jika stesen menetapkan `arrival_required`, `arrived_at` mesti ada (§10).

Entri yang tidak layak masih dipaparkan kepada staf (dikelabukan, berserta sebabnya) dan hanya dikira dalam "di hadapan anda" pada tracker apabila entri itu sendiri layak.

## 3. Susunan

Diberi set yang layak di *S* pada masa *t*:

1. **Kecemasan dahulu.** Entri yang Lawatannya mempunyai `urgent` = true (kategori URGENT atau ditanda kemudian), didahulukan, sesama mereka FIFO mengikut `joined_at`.
2. **Masa menunggu berpemberat.** Semua yang lain disusun mengikut `effective_wait = weight × (t − joined_at)` secara menurun.
3. **Seri** dipecahkan mengikut `joined_at` menaik, kemudian `ticket_number` menaik.

`weight` disalin daripada PriorityCategory semasa entri diwujudkan (INV-6). Dengan `WEIGHT_PRIORITY` = 2.0, pesakit keutamaan yang telah menunggu 10 minit berada pada kedudukan yang sama dengan pesakit standard yang telah menunggu 20 minit: pesakit keutamaan naik ke hadapan tanpa memotong setiap tiket standard.

**Tempat pelaksanaan.** Susunan yang berwibawa (authoritative) dikira dalam `qms-core` daripada set WAITING stesen pada setiap call-next dan setiap perubahan keadaan (set adalah kecil, paling banyak beberapa ratus). Projeksi pangkat yang terhasil ditulis ke set tersusun Redis `q:{station}` (skor = pangkat) untuk tracker dan paparan, dan dikira semula pada setiap event dan setiap `PROJECTION_TICK_SEC` kerana susunan berpemberat berubah dengan masa ([ADR-0006](../../adr/0006-ordering-in-core-redis-projection.md)). Skrin staf tidak sekali-kali mengira susunan secara setempat.

**Call-next** mengambil entri layak yang pertama dan mengalihkannya ke CALLED di titik servis yang memanggil. Jika set kosong, API mengembalikan 204 dan panel memaparkan *Tiada tiket lagi*. Call-next bersifat idempotent bagi setiap `Idempotency-Key` ([04](04-api.md)).

**Pengimbangan beban** antara stesen adalah urusan perjalanan ([03 §3.4](03-journey-rules.md)), bukan urusan giliran.

## 4. Virtual queue dan hold

Pesakit mempunyai `presence` = VIRTUAL selepas memilih *Tunggu di tempat lain* dalam tracker (atau secara lalai apabila daftar masuk melalui QR sendiri jauh dari stesen); PHYSICAL selepas *Saya sudah tiba* atau selepas dipanggil.

- **Tahap kepenuhan** = entri PHYSICAL dalam WAITING atau CALLED di *S* ÷ `waiting_capacity`.
- Apabila tahap kepenuhan ≥ `HOLD_ON`: entri VIRTUAL di *S* ditetapkan `held` = true (CallEvent HOLD) dan menjadi tidak layak; notifikasi FIVE_LEFT mereka ditangguhkan (SUPPRESSED, dinilai semula semasa release). Staf melihat sepanduk *Panggilan maya ditahan (hold)* dan amaran dibangkitkan (REQ-31).
- Apabila tahap kepenuhan < `HOLD_OFF`, atau sesuatu entri telah ditahan lebih lama daripada `MAX_HOLD_MIN`, entri itu dilepaskan (CallEvent RELEASE) dan FIVE_LEFT dinilai semula.
- Tracker memaparkan kepada pesakit yang ditahan "Ruang menunggu penuh. Kami akan memanggil anda sebentar lagi" dan posisi mereka dalam kalangan entri yang layak sahaja.

Sama ada "hold" bermaksud *menangguhkan panggilan* (seperti di atas) atau *menangguhkan notifikasi sahaja* ialah **OQ-03**; lalai di sini ialah menangguhkan panggilan, iaitu kaedah yang mengelakkan ruang menunggu daripada terlebih penuh.

**Dibina 11 Dis 2026:** `QueueService.rebalanceHold` berjalan semasa entri dicipta, panggil seterusnya, setiap kali titik servis dilepaskan, pada API-P05 dan setiap 60 saat (pelepasan tahanan maksimum); stesen dengan `waiting_capacity` 0 tidak pernah menahan (API-A20 menetapkan kapasiti). Bendera tahanan ada pada baris staf (`held`) dan dalam kedudukan penjejak (`held`). WalkingSkeletonIT 10.

## 5. Pencetus *5 lagi*

Bagi setiap entri WAITING *e* yang mempunyai langganan push atau nombor telefon, apabila bilangan entri layak di hadapan *e* dalam susunan semasa buat pertama kalinya menjadi ≤ `FIVE_LEFT_THRESHOLD`, satu Notification FIVE_LEFT dijadualkan sekali bagi setiap entri. Oleh sebab susunan berpemberat boleh mengalihkan sesuatu entri ke belakang buat seketika, pencetus ini berkunci (latched): setelah tercetus, ia tidak dicetuskan lagi bagi entri tersebut. Entri yang ditahan tidak mencetus sehingga dilepaskan (§4).

## 6. Call, recall, skip, no-show, reinstate

| Arahan | Prasyarat | Kesan |
|---|---|---|
| **call-next** (titik servis *sp*) | *sp* OPEN dan bukan SERVING | Entri layak pertama → CALLED; `call_count` = 1; diumumkan di TV, pintu bilik, telefon. |
| **recall** | entri CALLED atau SKIPPED atau NO_SHOW; `call_count` < `MAX_CALLS` (NO_SHOW: penindihan oleh staf dibenarkan, direkodkan) | `call_count` + 1; diumumkan semula. Daripada NO_SHOW ini ialah REINSTATE diikuti CALL. |
| **skip** | entri CALLED | → SKIPPED; dikira sebagai satu percubaan; *sp* dibebaskan supaya call-next boleh diteruskan. Entri yang di-skip kekal boleh dipanggil semula (recall) dan disenaraikan di bawah *No-show / skip*. |
| **no-show** | entri CALLED atau SKIPPED | → NO_SHOW (ditahan). Juga hasil daripada percubaan recall apabila `call_count` ≥ `MAX_CALLS`. |
| **serve-start** | entri CALLED | → SERVING. Bilik boleh mengkonfigurasi *serve-start tersirat semasa panggilan*. |
| **serve-complete** | entri SERVING (atau CALLED dengan serve-start tersirat) | → DONE; perjalanan bergerak maju; SIU^S14 dihantar keluar. |
| **transfer** | entri WAITING atau CALLED, sasaran OPEN | → TRANSFERRED; entri baharu di sasaran dengan `joined_at` dikekalkan apabila sasaran berada dalam lawatan dan hari yang sama (EC-08). |
| **mark-urgent** | lawatan bukan terminal; peranan staf klinikal | `visit.urgent` = true; entri semasa dan akan datang disusun sebagai U (INV-6); direkodkan. |

`CALL_TIMEOUT_MIN` selepas panggilan tanpa serve-start, skrin staf menyerlahkan entri tersebut dan menawarkan *Recall* dan *Skip*; tiada apa-apa yang berubah secara automatik. Pesakit yang daftar masuk semula selepas NO_SHOW kembali ke WAITING di hujung susunan (`joined_at` = sekarang); mengekalkan tempat mereka ialah pilihan bagi setiap fasiliti, lalai dimatikan (EC-09).

## 7. Anggaran masa menunggu

Dipaparkan pada tracker dan kiosk sebagai julat, bukan sekali-kali sebagai janji.

```
s̄(S)        = EWMA of (SERVE_END − SERVE_START) over the last ESTIMATE_WINDOW served entries at S,
               alpha = ESTIMATE_ALPHA, floored at Station.default_service_min
active(S)    = service points at S with status OPEN
ahead(e)     = eligible entries ordered before e
remaining    = max(0, s̄(S) − elapsed of the entry currently SERVING at e's likely service point), or 0
estimate(e)  = ahead(e) × s̄(S) / max(1, active(S)) + remaining
display      = round to 5 min; show as "~N min" with a ±30 % range in the detail view
```

Bagi PHARMACY, anggaran menggunakan EWMA bagi PREPARATION → READY sebagai ganti, dan tracker menyatakan "Ubat anda sedang disediakan" sehingga `pharmacy_stage` = READY.

Anggaran dikira semula bersama projeksi (§3) dan ditolak (push) sebagai EV tracker.position.

## 8. Penomboran tiket dan siri

Dimuktamadkan pada 8 Dis 2026 berdasarkan amalan pendaftaran HSI ([sumber](../../source/hsi-registration-series-2026-12-08.md), REQ-38, [ADR-0018](../../adr/0018-ticket-series-per-issuing-location.md)). Huruf pada tiket menamakan satu **siri** (pangkal), iaitu satu kumpulan kaunter di satu lokasi. Huruf itu bukan tahap keutamaan.

### 8.1 Siri dan lokasi pengeluaran

**Lokasi pengeluaran** ialah tempat yang mengeluarkan nombor (kiosk dan kaunter bersama), contohnya dewan pendaftaran utama. **Siri tiket** (*pangkal*) dimiliki oleh satu lokasi pengeluaran dan mempunyai:

| Medan | Maksud |
|---|---|
| `code` | Satu huruf, unik dalam fasiliti bagi hari itu, supaya satu nombor mengenal pasti satu lawatan |
| `name_bm`, `name_en` | Dipaparkan pada slip kiosk dan TV, cth. "Pangkal 2 · Kaunter 5–7" |
| `service_points` | Kaunter atau bilik yang melayan siri ini; ia memanggil siri ini sahaja (§8.4) |
| `digits` | Lebar berpad sifar, lalai 4 |
| `ordering` | WEIGHTED (lalai, §3) atau FIFO |
| `rules` | Cara pesakit ditetapkan kepada siri ini (§8.2) |

### 8.2 Memilih siri semasa nombor dikeluarkan

Peraturan semua siri di lokasi itu dinilai mengikut susunan `rank`. Padanan pertama menang.

1. **CATEGORY.** Kategori keutamaan lawatan (§8.5) ada dalam senarai peraturan. Di HSI: ELDERLY, OKU, PENSIONER atau BLOOD_DONOR → C.
2. **DEPARTMENT.** Jabatan bagi temujanji terbuka yang paling awal hari ini ada dalam senarai peraturan. Jabatan dipadankan dengan kod klinik atau lokasi HIS melalui `Station.his_code` dan `Station.department`.
3. **REDIRECT.** Jabatan itu tidak mengambil nombor di sini. Kiosk memaparkan mesej peraturan, contohnya "Pergigian: daftar di kaunter pergigian di tingkat bawah", dan tidak mengeluarkan nombor (EC-24).
4. **DEFAULT.** Sandaran bagi pesakit tanpa temujanji dan jabatan yang belum dipetakan (EC-25, OQ-18).

Kaunter boleh memilih siri secara manual bagi pesakit tanpa temujanji (API-S11). Siri yang dipilih disimpan pada lawatan dan tidak berubah (INV-6).

### 8.3 Pengagihan

- Format `{series}{N…}` berpad sifar mengikut `digits` siri, cth. `A0024`, `B0157`, `C0009`.
- Jujukan bermula semula setiap hari bagi setiap `(facility, service_date, series)` dan bermula pada 1 (INV-3). Pengagihan ialah upsert dengan kunci baris pada TicketSequence dalam transaksi yang mewujudkan entri.
- **Satu nombor sepanjang hari** (`Facility.ticket_scope` = FACILITY, REQ-01): nombor pertama yang diterima lawatan, biasanya di pendaftaran, ialah ID Lawatan dan digunakan semula bagi setiap entri seterusnya dalam lawatan itu. Lokasi yang dikonfigurasi dengan `own_numbering` (contohnya pendaftaran pergigian yang berasingan) memberi setiap entri di stesennya nombor daripada sirinya sendiri, walaupun lawatan sudah mempunyai nombor dari tempat lain; ID Lawatan kekal nombor pertama. Skop STATION, satu nombor bagi setiap stesen di semua tempat, kekal tersedia.
- Limpahan melebihi lebar siri ialah EC-06 (lalai: tambah satu digit; paparan direka untuk lima digit).

### 8.4 Layanan mengikut siri

Apabila titik servis mempunyai siri yang ditetapkan, kelayakan (§2) menerima syarat kelima: siri entri mestilah salah satu siri titik servis itu. Kaunter 6 di HSI memanggil tiket B sahaja, dan kaunter 8–10 memanggil tiket C sahaja. Dalam satu siri, susunan mengikut `ordering` siri: WEIGHTED menggunakan §3, FIFO menggunakan `joined_at`. Oleh itu keutamaan di pendaftaran datang daripada kaunter khas, bukan daripada pemberat. Di klinik dan farmasi, titik servis tidak mempunyai penapis siri, dan §3 menyusun semua entri yang layak mengikut pemberat kategori.

### 8.5 Kategori keutamaan

| Kategori | Cara diketahui | Siri HSI | Pemberat di klinik |
|---|---|---|---|
| STANDARD | Lalai | A atau B mengikut jabatan | `WEIGHT_STANDARD` |
| ELDERLY (*warga emas*) | HIS: umur ≥ 60, warganegara (`nation_code` = MYS), bukan pesara, sama seperti peraturan HIS `CheckWargaEmas` | C | `WEIGHT_PRIORITY` |
| OKU | HIS `persons.person_is_oku` | C | `WEIGHT_PRIORITY` |
| PENSIONER (*pesara*) | HIS `persons.occupation_code` = kod pesara (kelayakan PE, PE2) | C | `WEIGHT_STANDARD` sehingga OQ-20 |
| BLOOD_DONOR (*penderma darah*) | Diisytiharkan di kiosk, disahkan dengan buku derma darah di kaunter (tiada bendera HIS) | C | `WEIGHT_STANDARD` sehingga OQ-20 |
| PREGNANT | Kaunter atau bendera pesanan aktif (OQ-08) | Bukan siri pendaftaran di HSI (OQ-20) | `WEIGHT_PRIORITY` |
| URGENT | Arahan doktor | Tiada siri; bendera pada lawatan (INV-6) | Hadapan giliran (§3) |

Kategori yang tidak dapat dibuktikan di kaunter dibuang dengan rekod audit, dan nombor kekal (EC-23).

### 8.6 Seed pilot: pendaftaran utama HSI (migrasi V3)

| Siri | Kaunter | Peraturan | Nilai |
|---|---|---|---|
| A · Pangkal 1 | Kaunter 1–4 | DEPARTMENT (rank 2) | Ortho, wound, STO, spine, sport injection, XOA; surgical, SFUC, plastik, urologi, ERCP, scope, breast, EUS; unit luka bakar; fisio, rehab, OCT, OCC; diet dan nutrisi; onkologi, CT simulasi, kemo, daycare, radioterapi, DC, PDC; oftalmologi; dermatologi, fototerapi |
| B · Pangkal 2 | Kaunter 5–7 | DEPARTMENT (rank 2) | Pediatrik (MOC, DMC, CDC, neonat, renal, neuro), ENT, pertuturan, audiologi, BSER, oral; IMC, perubatan, MOPD, gastro, kardio, geriatrik; MTAC; X-ray, radiologi, CT, mamogram, MRI; hemodialisis, CAPD, nefrologi; O&G, SCOG, ginekologi; PAC, bius, anestesia, sakit, APS; psikiatri, kaunseling; TCM; ward review dan sakit dada (di bawah IMC) |
| C · Pangkal 3 | Kaunter 8–10 | CATEGORY (rank 1) | ELDERLY, OKU, PENSIONER, BLOOD_DONOR |
| — | — | REDIRECT (rank 3) | Pergigian → pendaftaran pergigian di tingkat bawah |
| A · Pangkal 1 | — | DEFAULT (rank 9) | Pesakit tanpa temujanji dan jabatan yang belum dipetakan, sehingga OQ-18 |

Nama jabatan dipetakan kepada kod klinik HIS semasa discovery (OQ-21). Siri C ialah FIFO, jadi kaunter 8–10 melayan pesakit keutamaan mengikut urutan ketibaan; A dan B ialah WEIGHTED. Kiosk `kiosk-1` dan stesen REG-01 dimiliki oleh REG-MAIN, yang juga lokasi lalai fasiliti.

### 8.7 Mengubah konfigurasi

Semua dalam §8.1–8.6 ialah data. ADMIN mengubahnya semasa sistem berjalan melalui skrin tetapan konsol staf atau API (API-A01..A04, API-A16..A19 dalam [04](04-api.md)); setiap perubahan diaudit dan berkuat kuasa dari daftar masuk atau panggilan seterusnya. API-A19 menjawab "siri manakah yang akan diterima pesakit ini?" bagi MRN sebenar atau bagi kategori dan jabatan, sebelum perubahan dilaksanakan. Tiket yang telah dikeluarkan tidak bertukar siri (INV-6).

## 9. Contoh berpandu

Menggunakan set data kanonik ([01 §7](01-domain-model.md)), stesen CLN-ORT pada 09:41, lima bilik, s̄ = 12 min, empat bilik aktif.

| Tiket | Siri | `joined_at` | Menunggu | `effective_wait` | Susunan |
|---|---|---|---|---|---|
| P0024 | P | 09:29 | 12 | 24 | 1 |
| A1024 | A | 09:20 | 21 | 21 | 2 |
| A1040 | A | 09:35 | 6 | 6 | 3 |
| P0031 | P | 09:38 | 3 | 6 | 4 (seri dengan A1040 → `joined_at` yang lebih awal menang) |

- Call-next dari Bilik 3 pada 09:41 → **P0024** CALLED (A1031 dipanggil pada 09:41 dari Bilik 3 dalam set data; dalam contoh ini Bilik 3 baru sahaja menyelesaikan A1031).
- Tracker A1024: di hadapan = 0 selepas P0024 dipanggil → posisi 1; anggaran = 0 × 12 / 4 + remaining ≈ "~5 min" (dibundarkan). FIVE_LEFT telah tercetus lebih awal apabila bilangan di hadapan pertama kali mencapai 5.
- Jika doktor menandakan A1040 sebagai kecemasan pada 09:42, susunan menjadi A1040, A1024, P0031.
- Jika tahap kepenuhan di CLN-ORT mencapai 0.90 (41 daripada 45 fizikal), entri VIRTUAL baharu ditahan; P0031, jika maya, akan menjadi tidak layak sehingga tahap kepenuhan turun di bawah 0.85 atau 20 minit berlalu.

---
## 10. Ketibaan di stesen (REQ-43)

Kaunter stesen mempunyai pengimbas QR USB (jenis *keyboard wedge*: ia menaip teks yang diimbas dan menghantar Enter) pada PC kaunter, dengan skrin ketibaan kaunter (SCR-21) dalam fokus. Pesakit mengimbas kod QR pada slip tiket atau pada tracker telefon; staf boleh menaip nombor tiket sebagai ganti.

| Peraturan | Kelakuan |
|---|---|
| Apa yang diimbas | QR slip dan telefon membawa URL tracker (`…/t/pt_…`). API-S22 menerima URL itu, token `pt_` sahaja, atau nombor tiket seperti `A0003`. |
| Apa yang direkod | `arrived_at` pada entri hidup lawatan **di stesen ini**; `presence` menjadi PHYSICAL. Masa pertama dikekalkan: imbasan kedua menjawab `first_arrival: false` dengan masa asal. Audit `queue.arrive`, event EV-14 ke strim staf stesen, posisi tracker disegarkan. |
| Pendaftaran | Entri yang dicipta oleh daftar masuk di stesen REGISTRATION dikira tiba semasa dicipta: pesakit sedang berdiri di situ. |
| Ketibaan tersirat | Serve-start atau selesai pada entri tanpa `arrived_at` menetapkannya: pesakit jelas telah datang. |
| Stesen salah | Lawatan tiada entri hidup di sini: 409 `NOT_AT_STATION` menamakan stesen tempat ia hidup, dalam bahasa permintaan (EC-32). Tiada apa yang direkod. |
| Belum daftar masuk | Kod temujanji (`pa_`, daripada pautan SMS) dan bukan kod lawatan: 409 `NOT_CHECKED_IN` (EC-34). |
| Tidak dikenali atau tamat | 404 bagi kod atau tiket yang tidak dikenali; 410 bagi token yang tamat tempoh. |
| `arrival_required` | Bagi setiap stesen (API-A20, lalai mati). Apabila hidup, entri yang belum tiba tidak layak (§2 peraturan 6) dan menunjukkan sebab `NOT_ARRIVED`; apabila mati, ketibaan hanyalah maklumat untuk panel panggilan. |

Skrin kaunter menjawab pesakit dengan nombor tiket, nama bersamar, "*n* di depan · anggaran *m* minit" daripada posisi tracker, dan kosong selepas beberapa saat untuk imbasan seterusnya.

*Keperluan diliputi: REQ-43 (ketibaan), REQ-07 (anggaran, posisi), REQ-08 (hold maya, 5 lagi), REQ-18 (pemberat), REQ-19 (penomboran), REQ-38 (siri), REQ-20 (no-show), REQ-23 (kelayakan farmasi), REQ-05 (`CHECK_IN_WINDOW_MIN`).*
