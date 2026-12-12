# 02 · Algoritma Giliran

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** kelayakan, susunan, hold virtual queue, pencetus *5 lagi*, pemasaan call/recall/skip/no-show, anggaran masa menunggu dan ramalannya daripada sejarah, penomboran tiket, peraturan tidak hadir automatik dan lewat tiba, amaran kapasiti stesen, pemberat berpuasa makmal, dan semua pemalar giliran dan pemasaan. Keadaan ditakrifkan dalam [01-domain-model.md](01-domain-model.md) §3.2; peraturan perjalanan dalam [03-journey-rules.md](03-journey-rules.md).

## 1. Pemalar

Ditakrifkan sekali di sini; dirujuk mengikut nama di tempat lain. Semuanya boleh dikonfigurasi bagi setiap fasiliti kecuali dinyatakan sebaliknya; nilai lalai di bawah.

| Pemalar | Lalai | Maksud |
|---|---|---|
| `WEIGHT_STANDARD` | 1.0 | Pemberat kategori STANDARD dan kategori tanpa keutamaan klinik (§8.5) |
| `WEIGHT_PRIORITY` | 2.0 | Pemberat kategori dengan keutamaan klinik (ELDERLY, OKU, PREGNANT secara lalai, §8.5); masa menunggu dikira dua kali ganda |
| `MAX_CALLS` | 3 | Percubaan panggilan (panggilan pertama + recall atau skip) sebelum entri menjadi NO_SHOW; juga bilangan panggilan lalai sebelum peraturan tidak hadir automatik bertindak (§6.1) |
| `CALL_TIMEOUT_MIN` | 3 | Minit selepas panggilan tanpa serve-start sebelum skrin staf menggesa *Recall / Skip*; tiada perubahan keadaan secara automatik, kecuali di stesen yang menghidupkan peraturan tidak hadir automatik (§6.1) |
| `FIVE_LEFT_THRESHOLD` | 5 | Bilangan entri layak di hadapan yang mencetuskan notifikasi FIVE_LEFT |
| `HOLD_ON` | 0.90 | Tahap kepenuhan pada atau melebihi nilai ini entri maya ditahan (hold) |
| `HOLD_OFF` | 0.85 | Tahap kepenuhan di bawah nilai ini entri yang ditahan dilepaskan (release) (histeresis) |
| `MAX_HOLD_MIN` | 20 | Tempoh paling lama entri maya kekal ditahan sebelum dilepaskan tanpa mengira tahap kepenuhan (keadilan) |
| `CHECK_IN_WINDOW_MIN` | 60 | Minit sebelum temujanji pertama apabila daftar masuk sendiri dan kiosk dibuka (boleh ditindih bagi setiap stesen) |
| `ESTIMATE_ALPHA` | 0.3 | Faktor pelicinan EWMA untuk masa servis |
| `ESTIMATE_WINDOW` | 20 | Bilangan entri terkini yang telah dilayani yang menyuap EWMA |
| `PROJECTION_TICK_SEC` | 30 | Selang masa projeksi susunan Redis dikira semula walaupun tanpa event |
| `AUTO_NO_SHOW_SWEEP_SEC` | 30 | Selang masa sapuan tidak hadir automatik (§6.1); property `hqs.queue.auto-no-show-sweep-sec`, bukan bagi setiap stesen |
| `LATE_ARRIVAL_MIN` | mati (tiada) | Minit selepas temujanji yang melebihinya daftar masuk dikira lewat (§6.2); ditetapkan bagi setiap stesen (`Station.late_arrival_min`, 1–480; tiada = peraturan mati) melalui API-A20 |
| `ALERT_EVAL_SEC` | 60 | Selang masa amaran kapasiti stesen dinilai (§11); property `hqs.alerts.evaluate-interval`, bukan bagi setiap stesen |
| `ALERT_CLEAR_RATIO` | 0.80 | Pecahan had yang di bawahnya amaran kapasiti aktif dibersihkan (histeresis, §11); tidak boleh dikonfigurasi |
| `PREDICTION_HISTORY_WEEKS` | 8 | Bilangan minggu entri selesai yang diagregatkan ke dalam profil masa menunggu stesen (§7.1); property `hqs.queue.prediction-history-weeks`, bukan bagi setiap stesen |
| `PREDICTION_MIN_SAMPLES` | 5 | Bilangan entri yang dilayani hari ini apabila anggaran langsung dan sejarah berpemberat sama dalam gabungan (§7.1); juga menetapkan had sejarah nipis; property `hqs.queue.prediction-min-samples` |
| `FASTING_PRIORITY_UNTIL` | 10:00 | Waktu tempatan sehingga entri makmal pesakit berpuasa berpemberat seperti kategori keutamaan (§12); property `hqs.lab.fasting-priority-until`, bukan bagi setiap stesen |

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
| **call-next** (titik servis *sp*) | *sp* OPEN, tidak berehat, dan bukan SERVING | Entri layak pertama → CALLED; `call_count` = 1; diumumkan di TV, pintu bilik, telefon. |
| **pause** (*sp* berehat, "Rehat") | *sp* tiada entri CALLED atau SERVING (jika ada, 409 `SERVICE_POINT_BUSY`, EC-35) | `paused_at` ditetapkan (pause kali kedua mengekalkan masa pertama); call-next di *sp* menjawab 409 `SERVICE_POINT_PAUSED`; paparan pintu menunjukkan rehat tanpa nombor; EV-15 (REQ-44, API-S23). |
| **resume** ("Sambung") | *sp* sedang berehat (jika tidak, tiada kesan) | `paused_at` dikosongkan; call-next berfungsi semula; EV-16 (API-S24). |
| **recall** | entri CALLED atau SKIPPED atau NO_SHOW; `call_count` < `MAX_CALLS` (NO_SHOW: penindihan oleh staf dibenarkan, direkodkan) | `call_count` + 1; diumumkan semula. Daripada NO_SHOW ini ialah REINSTATE diikuti CALL. |
| **skip** | entri CALLED | → SKIPPED; dikira sebagai satu percubaan; *sp* dibebaskan supaya call-next boleh diteruskan. Entri yang di-skip kekal boleh dipanggil semula (recall) dan disenaraikan di bawah *No-show / skip*. |
| **no-show** | entri CALLED atau SKIPPED | → NO_SHOW (ditahan). Juga hasil daripada percubaan recall apabila `call_count` ≥ `MAX_CALLS`. |
| **serve-start** | entri CALLED | → SERVING. Bilik boleh mengkonfigurasi *serve-start tersirat semasa panggilan*. |
| **serve-complete** | entri SERVING (atau CALLED dengan serve-start tersirat) | → DONE; perjalanan bergerak maju; SIU^S14 dihantar keluar. |
| **transfer** | entri WAITING atau CALLED, sasaran OPEN | → TRANSFERRED; entri baharu di sasaran dengan `joined_at` dikekalkan apabila sasaran berada dalam lawatan dan hari yang sama (EC-08). |
| **mark-urgent** | lawatan bukan terminal; peranan staf klinikal | `visit.urgent` = true; entri semasa dan akan datang disusun sebagai U (INV-6); direkodkan. |

**Pratonton pesakit seterusnya** (REQ-45, API-S25): panel panggilan bertanya entri mana yang akan dipilih oleh call-next sekarang di *sp*. Pratonton menggunakan pemilih yang sama seperti call-next (kelayakan §2, susunan §3, siri titik servis §8.4) dan tidak mengubah apa-apa; jawapannya *tiada* jika tiada entri yang layak, dan ia dimuat semula bersama setiap muat semula giliran, jadi ia boleh berbeza daripada panggilan sebenar jika giliran berubah di antaranya.

`CALL_TIMEOUT_MIN` selepas panggilan tanpa serve-start, skrin staf menyerlahkan entri tersebut dan menawarkan *Recall* dan *Skip*; tiada apa-apa yang berubah secara automatik melainkan stesen menghidupkan peraturan tidak hadir automatik (§6.1). Pesakit yang daftar masuk semula selepas NO_SHOW kembali ke WAITING di hujung susunan (`joined_at` = sekarang); mengekalkan tempat mereka ialah pilihan bagi setiap fasiliti, lalai dimatikan (EC-09).

### 6.1 Tidak hadir automatik (REQ-50)

Bagi setiap stesen, dimatikan secara lalai (migrasi V10, ditetapkan melalui API-A20, tab tetapan "Peraturan giliran"). Medan stesen: `auto_no_show_enabled` (lalai false), `auto_no_show_after_calls` (1–10; tiada = `MAX_CALLS`) dan `auto_requeue_once` (lalai true).

| Peraturan | Kelakuan |
|---|---|
| Sapuan | Setiap `AUTO_NO_SHOW_SWEEP_SEC`, di setiap stesen yang menghidupkan peraturan ini, sistem menyemak entri CALLED. |
| Bila ia bertindak | Entri telah dipanggil sekurang-kurangnya `auto_no_show_after_calls` kali (panggilan pertama dan recall) dan `CALL_TIMEOUT_MIN` telah berlalu sejak `last_called_at` tanpa serve-start. Entri SERVING, SKIPPED dan NO_SHOW tidak pernah disentuh. |
| Kali pertama: diulang giliran | Jika `auto_requeue_once` hidup dan entri belum pernah diulang giliran (`requeue_count` = 0): kembali ke WAITING di hujung susunan (`joined_at` = sekarang) dengan **nombor tiket yang sama**; `call_count` ditetapkan semula kepada 0; `requeue_count` + 1; titik servis dibebaskan supaya call-next boleh diteruskan. CallEvent SKIP (nota `AUTO_REQUEUE`); event `entry.skipped` (dengan `requeued` true) dan EV-02 `queue.updated`. Panel panggilan menunjukkan cip "Diulang giliran". |
| Kali berikutnya, atau ulang giliran dimatikan | → NO_SHOW (`held`), sama seperti no-show oleh staf: CallEvent NO_SHOW (nota `AUTO`), EV-07 `entry.no_show`. |
| Staf | Masih boleh recall entri SKIPPED atau NO_SHOW (§6 *recall*, reinstate); recall manual sebelum sapuan bertindak hanya memulakan semula tempoh dari panggilan baharu. |
| Audit | Setiap tindakan automatik ditulis dengan aktor SYSTEM: `queue.auto_requeue` atau `queue.no_show` dengan sebab `AUTO_NO_SHOW`. |

Apabila peraturan ini mati (lalai), `CALL_TIMEOUT_MIN` hanya menggesa staf, seperti dalam §6.

### 6.2 Lewat tiba (REQ-51)

Bagi setiap stesen, dimatikan secara lalai: `LATE_ARRIVAL_MIN` stesen (lajur `late_arrival_min`, migrasi V10; tiada = mati).

| Peraturan | Kelakuan |
|---|---|
| Bila dinilai | Semasa entri giliran dicipta: masa daftar masuk lawatan berbanding temujanji bagi **langkah itu** (temujanji stesen itu sendiri, bukan yang pertama pada hari itu). |
| Lewat | Daftar masuk lebih daripada `LATE_ARRIVAL_MIN` selepas temujanji: `late_min` direkod pada entri; entri mengekalkan label kategorinya tetapi mengambil `WEIGHT_STANDARD`; `joined_at` tidak pernah lebih awal daripada masa daftar masuk. |
| Stesen `arrival_required` | Dinilai semula semasa imbasan kaunter (API-S22, §10), dengan masa imbasan sebagai rujukan; jika lewat, `joined_at` menjadi masa imbasan. Entri yang sudah lewat dibiarkan. |
| Tidak terjejas | Pesakit URGENT kekal di hadapan (§3); walk-in dan entri tanpa temujanji tidak pernah lewat; pesakit yang tepat masa tidak berubah. |
| Kelihatan | QueueEntryView (API-S01) membawa `late`, `late_min`; posisi tracker (API-P03, EV-09) membawa `late`; grid panel panggilan dan tracker menunjukkan cip "Lewat". |
| Audit | `queue.late_arrival` dengan aktor SYSTEM, pemberat sebelum dan selepas, `late_min`, `joined_at`. |

Ini mengubah pemberat selepas titik penciptaan INV-6 hanya di stesen `arrival_required`, iaitu apabila imbasan kaunter ialah saat pesakit memasuki giliran yang boleh dipanggil.

## 7. Anggaran masa menunggu

Dipaparkan pada tracker sebagai julat, bukan sekali-kali sebagai janji. Ditulis semula 11 Dis 2026 bagi ramalan daripada sejarah (REQ-58, migrasi V15); bahagian langsung ialah EWMA yang sedia ada.

```
live(S)      = EWMA (SERVE_END − SERVE_START) bagi ESTIMATE_WINDOW entri terakhir yang dilayani di S,
               alpha = ESTIMATE_ALPHA, tidak kurang daripada Station.default_service_min
active(S)    = titik servis di S berstatus OPEN dan TIDAK berehat (§6 pause); di stesen yang kaunternya
               dibahagi mengikut siri (§8.4), hanya titik yang memanggil siri pesakit itu
ahead(e)     = entri layak yang disusun sebelum e
hist         = sejarah terkumpul bagi jam-jam yang diliputi masa menunggu (§7.1), atau tiada
today        = entri yang dilayani di S sejak tengah malam waktu tempatan
w            = today / (today + PREDICTION_MIN_SAMPLES)          (1 jika tiada sejarah, 0 jika belum ada yang dilayani hari ini)
mid          = w × live + (1 − w) × hist.service_median
high         = w × live × 1.3 + (1 − w) × hist.service_P80
estimate(e)  = round5(ahead(e) × mid / max(1, active(S)))
range(e)     = low = estimate(e); high = ceil5(ahead(e) × high / max(1, active(S))), sekurang-kurangnya low + 5 jika ahead > 0
display      = "~15–25 min" (low–high); "~N min" apabila julat menguncup; petunjuk "Anggaran kasar" apabila keyakinan rendah
```

**Bilik yang berehat tidak lagi dikira.** Sejak 11 Dis 2026 titik servis yang `paused_at`-nya ditetapkan (REQ-44) dikecualikan daripada `active(S)`, maka anggaran bertambah semasa bilik berehat; sebelum ini ia dikira (item terbuka [plan/05](../plan/05-backlog.md) E5.7 yang dahulu kini ditutup).

Setiap anggaran membawa `estimate_source` ∈ {`live` (tiada sejarah yang boleh digunakan), `history` (belum ada yang dilayani hari ini), `blend`} dan `estimate_confidence` ∈ {`high`, `medium`, `low`}: sejarah dianggap *nipis* jika kurang daripada 3 hari mempunyai servis pada jam yang digunakan atau kurang daripada 4 × `PREDICTION_MIN_SAMPLES` entri dilayani; sisi langsung *nipis* jika kurang daripada `PREDICTION_MIN_SAMPLES` dilayani hari ini; `high` apabila kedua-duanya tidak nipis, `medium` apabila satu nipis, `low` apabila kedua-duanya nipis. Faktor 1.3 ialah jalur ±30 % yang dahulu, dikekalkan bagi sisi langsung.

Bagi PHARMACY, anggaran menggunakan EWMA bagi PREPARATION → READY sebagai ganti, dan tracker menyatakan "Ubat anda sedang disediakan" sehingga `pharmacy_stage` = READY; entri farmasi tidak menyertai sejarah atau metrik ketepatan.

Anggaran dikira semula bersama projeksi (§3) dan ditolak (push) sebagai EV-09 `tracker.position` dengan julat, sumber dan keyakinan (API-P03). Giliran staf (API-S01) membawa ramalan yang sama sekali bagi setiap stesen untuk **entri layak yang terakhir** (`station.expected_wait`), dipaparkan pada panel panggilan sebagai cip "Anggaran tunggu (terakhir)".

### 7.1 Profil masa menunggu dan ramalan daripada sejarah (REQ-58)

Dibina 11 Dis 2026 (`WaitProfileService`, `WaitPrediction`; migrasi V15). Agregat sahaja, tiada data pesakit ([ADR-0021](../../adr/0021-ai-model-hosting-and-data-minimisation.md)).

| Topik | Peraturan |
|---|---|
| Profil | StationWaitProfile ([01 §2.4](01-domain-model.md)): satu baris bagi setiap stesen × hari ISO (1 = Isnin .. 7 = Ahad) × jam tempatan (zon waktu fasiliti) bagi `PREDICTION_HISTORY_WEEKS` minggu sebelum hari binaan (hari binaan itu sendiri dikecualikan). Masa servis SERVE_START → SERVE_END dimasukkan ke jam servis bermula: `samples`, `days` yang mempunyai servis, median dan P80. Masa menunggu `joined_at` → CALL pertama dimasukkan ke jam pesakit menyertai: `wait_samples`, median dan P80. `throughput_per_hour` = samples ÷ days; `open_points` = purata titik servis berbeza yang melayan dalam jam itu. Hanya entri yang berakhir DONE dikira. |
| Binaan | Setiap malam pada 02:15 waktu fasiliti (property cron `hqs.queue.prediction-rebuild-cron`), dan atas permintaan melalui API-A26 (ADMIN, diaudit `queue.wait_profile.rebuild`); satu binaan menggantikan setiap baris. Ramalan membaca salinan cache, dimuat semula selepas binaan dan setiap 10 minit. |
| Kumpulan sejarah | Baldi jam semasa dan jam-jam yang dicapai oleh masa menunggu langsung (`ahead × live / active`, paling banyak 3 jam ke hadapan) dikumpulkan, berpemberat `samples`; `days` ialah yang terbesar antara baldi. Tiada baldi dengan data servis → `hist` = tiada dan anggaran `live` sahaja. |
| Ramalan | §7 di atas: `w` beralih daripada sejarah ke EWMA langsung hari ini apabila bilangan yang dilayani hari itu melepasi `PREDICTION_MIN_SAMPLES`. Sejarah masuk sebagai masa servis bagi setiap pesakit; median menunggu stesen adalah untuk halaman laporan, bukan untuk gabungan. |
| Disimpan semasa menyertai | `QueueEntry.predicted_wait_min` = `estimate` apabila entri dicipta (kedudukannya sendiri dalam susunan, mengira entri di hadapannya). |
| Ketepatan | Pada panggilan **pertama** entri, \|`predicted_wait_min` − `joined_at` → CALL sebenar\| direkodkan dalam ringkasan taburan `qms_prediction_abs_error_minutes{station}` ([09 §4](09-nfr-operations.md)); farmasi dan entri tanpa ramalan tersimpan dilangkau. Sasaran REQ-58 (70 % panggilan dalam julat yang dipaparkan) dibaca daripada metrik ini dan jalur P80; belum ada pada dashboard. |
| Bacaan | API-A25 `GET /admin/wait-profile?station=&dow=` (ADMIN atau MANAGEMENT) memulangkan baris bersama tetingkap dan masa binaan; halaman "Profil masa menunggu" (SCR-17, [06 §13](06-screens.md)) melukis median menunggu setiap jam dengan penanda P80. |
| Belum dibina | Baris sebab pada tracker ("sejarah Isnin, 2 bilik dibuka"); julat pada slip kiosk dan TV; suis bagi setiap stesen; angka tunggal yang dahulu kekal sebagai `estimate_min` = `low` bagi klien lama. |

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

TV pendaftaran mengikut pembahagian yang sama: satu lajur bagi setiap siri bersama kaunter siri itu ("Pangkal 1 · Kaunter 1–4"), masing-masing dengan panggilan semasa dan tiga panggilan terakhir (REQ-49, [06 §9](06-screens.md)).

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
| Lewat tiba | Di stesen `arrival_required` yang menetapkan `LATE_ARRIVAL_MIN`, imbasan dinilai berbanding temujanji langkah itu; pesakit yang lewat menyertai giliran pada masa imbasan dengan pemberat standard (§6.2, REQ-51). |

Skrin kaunter menjawab pesakit dengan nombor tiket, nama bersamar, "*n* di depan · anggaran *m* minit" daripada posisi tracker, dan kosong selepas beberapa saat untuk imbasan seterusnya.

## 11. Amaran kapasiti stesen (REQ-52)

Bagi setiap stesen, dimatikan secara lalai (migrasi V11): `wait_alert_minutes` (masa menunggu semasa paling lama) dan `queue_length_alert` (bilangan WAITING); tiada atau 0 = mati. Ditetapkan melalui API-A22 (tab tetapan "Amaran kapasiti").

| Peraturan | Kelakuan |
|---|---|
| Penilaian | Setiap `ALERT_EVAL_SEC`, bagi setiap stesen yang mempunyai had: masa menunggu semasa paling lama dalam kalangan entri WAITING (sekarang − `joined_at`, minit) dan bilangan WAITING. |
| Naik | Nilai ≥ had dan tiada amaran aktif jenis itu: StationAlert dibuka (paling banyak satu aktif bagi setiap stesen dan jenis), EV-17 `station.alert_raised` ke strim staf stesen; pembilang `qms_station_alerts_raised_total` + 1. Semasa aktif, nilai puncak disimpan. |
| Bersih | Nilai < `ALERT_CLEAR_RATIO` × had yang sedang berkuat kuasa, atau had dimatikan: `cleared_at` dan nilai direkod, EV-18 `station.alert_cleared`. |
| Perubahan had | Dinilai semula serta-merta dengan had baharu (EC-37). |
| Tempat dipaparkan | Sepanduk panel panggilan (API-S26, SCR-11), tab tetapan dengan amaran aktif dan sejarah (API-A22, SCR-19), gauge Prometheus ([09 §4](09-nfr-operations.md)). |

## 12. Giliran makmal: pemberat berpuasa dan pengambilan sampel (REQ-61)

Dibina 11 Dis 2026 (modul `lab`, `LabService`, `LabRules`; migrasi V16). Kedudukan langkah LAB dalam perjalanan ialah [03 §3.1](03-journey-rules.md); bahagian ini ialah giliran di stesen LAB itu sendiri. Kaunter makmal memanggil, memanggil semula, melangkau dan menanda tidak hadir dengan perintah biasa (§6, API-S03..S06); stesen ini stesen biasa bagi kelayakan (§2) dan susunan (§3), dengan dua tambahan.

| Peraturan | Tingkah laku |
|---|---|
| Pemberat berpuasa | Entri makmal WAITING bagi pesakit yang mempunyai pesanan berpuasa (`LabOrder.fasting`, [01 §2.2](01-domain-model.md)) mengambil `WEIGHT_PRIORITY` sehingga `FASTING_PRIORITY_UNTIL` waktu tempatan apabila nilai itu lebih tinggi daripada pemberat kategorinya sendiri; pemberat sendiri bagi entri lewat ialah `WEIGHT_STANDARD` (§6.2). Selepas waktu potong entri kembali kepada pemberatnya sendiri. Fungsi tulen `LabRules.weight`. |
| Bila digunakan | Pada setiap `queue.updated` di stesen LAB (pemberat semua entri WAITING di sana disemak semula) dan oleh tugas setiap minit, supaya pemberat tamat pada waktu potong walaupun giliran tidak berubah. Pemberat berubah di tempatnya; nombor dan peraturan susunan tidak (INV-6 selainnya tidak berubah: inilah satu-satunya pemberat yang berubah mengikut jam). |
| Segera | Pesanan dengan `priority` URGENT dipaparkan sebagai "Segera" pada konsol makmal; ia tidak dengan sendirinya membawa lawatan ke hadapan (itu `visit.urgent`, §3). |
| Sampel diambil | "Sampel diambil" (API-S28) pada entri CALLED atau SERVING: serve-start jika baru dipanggil, kemudian serve-complete; pesanan makmal terbuka pesakit di stesen itu mendapat `collected_at` / `collected_by`; audit `lab.collected`; EV-19 `lab.stage_changed` (COLLECTED). Apa sahaja yang menyelesaikan entri makmal (serve-complete daripada panel panggilan HIS) merekodkan pengambilan dengan cara yang sama. Perjalanan maju mengikut [03 §4](03-journey-rules.md): ke klinik, atau menahan klinik menunggu keputusan. |
| Keputusan sedia | MSG-09 ([05 §5](05-his-integration.md)) menetapkan `result_ready_at`; EV-19 (RESULT_READY) dan `queue.updated` sampai ke konsol makmal; tracker diberitahu "Keputusan sedia — sila ke {klinik}" apabila langkah klinik menjadi ACTIVE. |
| Papan | API-S27 mengumpulkan entri langsung stesen kepada *Menunggu* (WAITING), *Dipanggil* (CALLED, SERVING) dan yang terlepas (SKIPPED, NO_SHOW), dan menambah pesanan hari ini yang telah diambil di stesen itu sebagai kad *Diambil* (diambil, keputusan belum ada) dan *Keputusan sedia* (setiap pesanan pesakit itu mempunyai keputusan), satu kad bagi setiap pesakit, terbaharu dahulu; nama ujian sahaja, tidak sekali-kali keputusan. |
## 13. Kumpulan keluarga (REQ-62)

Seorang penjaga, beberapa pesakit: ibu bapa mendaftarkan dua anak berturut-turut. Daftar masuk kedua menamakan token penjejak anak pertama (`group_token` pada API-D02, API-D10 dan API-P15); lawatan-lawatan itu menyertai satu `visit_group` (migrasi V17) dengan paling banyak `GROUP_MAX` = 4 ahli. Tiada yang lain dikongsi: setiap anak mengekalkan lawatan, tiket (siri yang sama jika didaftarkan di lokasi yang sama), encounter HIS, bayaran dan pautan penjejak sendiri, dan kumpulan tidak membawa data peribadi.

Tiga peraturan, semuanya pada senarai tersusun stesen §3; kelayakan §2 tidak berubah:

1. **Sauh.** Untuk susunan, setiap ahli kumpulan mengambil `joined_at` terawal antara entri kumpulan yang layak di stesen itu. Dengan pemberat yang sama ahli-ahli disusun bersebelahan mengikut nombor tiket, dan pesakit yang mendaftar antara dua anak itu disusun selepas kedua-duanya. Pemberat masih terpakai bagi setiap entri, jadi anak berkeutamaan boleh mendahului adik-beradik standard.
2. **Satu bilik pada satu masa (tangguh).** Semasa seorang ahli DIPANGGIL atau DILAYAN di satu bilik, bilik-bilik lain di stesen itu melangkau ahli kumpulan yang menunggu dan memanggil pesakit bukan ahli seterusnya. Penjaga tidak pernah diminta berada di dua bilik serentak (EC-56).
3. **Ikut.** Bilik yang menyelesaikan seorang ahli dalam `GROUP_FOLLOW_WINDOW` (30 minit) memanggil ahli kumpulan yang menunggu seterusnya dahulu, walaupun pesakit keutamaan mempunyai masa menunggu berwajaran yang lebih panjang, melainkan kepala senarai ialah kes segera (§3). Setelah keluarga itu selesai, bilik kembali kepada susunan berwajaran (EC-57).

Kedudukan penjejak ("di depan") seorang ahli dikira daripada sauh, jadi anak kedua melihat tepat satu lebih di depan daripada anak pertama. Kumpulan bertindak mengikut stesen: anak yang dihantar ke makmal sementara adik-beradiknya kekal di klinik disusun sendiri di makmal (EC-55). Ahli yang tidak menjawab panggilan dikendalikan oleh §6 sahaja; adik-beradik mengekalkan tempat (EC-58). Staf melihat ikon keluarga pada baris grid (`group_size`); slip kiosk dan penjejak menyenaraikan nombor keluarga; API-P20 memberi telefon pendaftar satu token penjejak bagi setiap ahli dan menolak pautan peneman (EC-48). Terbuka: OQ-32.


---
*Keperluan diliputi: REQ-50 (tidak hadir automatik), REQ-51 (lewat tiba), REQ-52 (amaran kapasiti), REQ-58 (ramalan daripada sejarah, §7, §7.1), REQ-61 (pemberat berpuasa dan pengambilan sampel makmal, §12), REQ-43 (ketibaan), REQ-44 (rehat, dikecualikan daripada anggaran), REQ-45 (pratonton), REQ-49 (TV mengikut siri), REQ-07 (anggaran, posisi), REQ-08 (hold maya, 5 lagi), REQ-18 (pemberat), REQ-19 (penomboran), REQ-38 (siri), REQ-20 (no-show), REQ-23 (kelayakan farmasi), REQ-05 (`CHECK_IN_WINDOW_MIN`).*
