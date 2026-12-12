# 03 · Peraturan perjalanan

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** cara perjalanan sesuatu Lawatan (senarai stesen yang tersusun) dibina semasa daftar masuk dan dimajukan sepanjang hari, lima jenis peraturan serta konfigurasinya, dan kelakuan tetingkap daftar masuk. Susunan giliran *di dalam* sesuatu stesen diliputi oleh [02-queue-algorithm.md](02-queue-algorithm.md); entiti dan keadaan diliputi oleh [01-domain-model.md](01-domain-model.md).

## 1. Input

| Input | Sumber | Kegunaan |
|---|---|---|
| Temujanji pesakit untuk hari ini | HIS SIU ([05](05-his-integration.md)) | Satu langkah calon bagi setiap stesen yang berbeza |
| Pesanan makmal | HIS ORM (MSG-04, dengan `pre_clinic`, `wait_for_result`, `fasting`, ujian; MSG-09 keputusan sedia) | Langkah LAB dan kedudukannya (§3.1); klinik menunggu keputusan (§4) |
| Preskripsi | HIS RDE | Langkah PHARMACY (dicipta apabila RDE tiba, bukan semasa daftar masuk) |
| Caj | Suapan caj HIS (OQ-06) | Langkah BILLING |
| Stesen pertama walk-in | Staf kaunter (REQ-04) | Langkah pertama apabila tiada temujanji |
| Stesen | Konfigurasi admin (REQ-28): `his_code`, jenis, waktu operasi, status, kapasiti | Pemetaan dan kelayakan |
| Peraturan turutan | Konfigurasi admin, disusun mengikut `priority` | §3 |

## 2. Membina perjalanan semasa daftar masuk

1. **Kumpul calon.** Satu JourneyStep bagi setiap stesen yang berbeza dalam kalangan temujanji hari ini (dua temujanji di stesen yang sama menjadi satu langkah, EC-01) dan pesanan makmal yang masih terbuka. Pesakit walk-in mendapat stesen yang dipilih oleh staf kaunter. `origin` merekodkan dari mana setiap langkah berasal.
2. **Laksanakan peraturan mengikut susunan `priority`** (§3). Peraturan menambah tepi `depends_on`, memasukkan langkah, atau menetapkan parameter stesen. Peraturan yang merujuk jenis stesen yang tidak terdapat dalam perjalanan tidak melakukan apa-apa.
3. **Tetapkan `seq`** melalui isihan topologi `depends_on`; seri diselesaikan mengikut waktu temujanji, kemudian mengikut peraturan LOAD_BALANCE (§3.4).
4. **Aktifkan langkah pertama.** Sesuatu langkah adalah READY apabila setiap langkah `depends_on` telah DONE atau SKIPPED dan stesennya OPEN (INV-12). Dalam kalangan langkah READY, tepat satu menjadi ACTIVE dan mendapat QueueEntry (pesakit berada dalam satu giliran sahaja pada satu masa); LOAD_BALANCE memilih yang mana apabila beberapa langkah READY. PHARMACY ialah pengecualian: entrinya wujud sejak RDE tiba dengan `pharmacy_stage` = SCREENING dan tidak layak dipanggil sehingga READY ([02 §2](02-queue-algorithm.md)).
5. **Keluarkan nombor giliran** bagi entri ACTIVE (INV-3) dan token tracker.

Perjalanan dibina semula secara inkremental, bukan dari awal, apabila pesanan atau temujanji HIS baharu tiba sepanjang hari (§4).

## 3. Jenis peraturan

Setiap SequencingRule mempunyai `type`, `config` (JSON), `priority` (nilai lebih rendah dijalankan dahulu), `active`, `note`. Nilai lalai di bawah dibenihkan untuk pilot dan boleh disunting dalam skrin admin (REQ-15, REQ-28).

### 3.1 DEPENDENCY: "makmal sebelum klinik"

```json
{ "before": "LAB", "after": "CLINIC", "reason_en": "Results must be ready before the doctor", "override_roles": ["COUNTER", "CLINIC"], "during_consultation": "AFTER" }
```

Jika perjalanan mengandungi satu langkah jenis `before` dan satu atau lebih langkah jenis `after`, setiap langkah `after` mendapat `depends_on` langkah `before` tersebut. Staf yang mempunyai peranan dalam `override_roles` boleh melangkau kebergantungan ini (EC-03): langkah LAB ditanda SKIPPED dengan sebab dan langkah klinik menjadi READY; tindakan override ini diaudit (belum dibina).

**Kedudukan langkah LAB daripada pesanan makmal (REQ-61, dibina 11 Dis 2026, migrasi V16).** Pesanan makmal (MSG-04) membawa `pre_clinic`; engine memutuskan sekali bagi setiap pesanan di mana langkah LAB-nya diletakkan dan merekodkannya pada pesanan itu (`LabOrder.placement`, [01 §2.2](01-domain-model.md)):

| Pesanan menyatakan | Langkah klinik ACTIVE atau DONE | Kedudukan |
|---|---|---|
| `pre_clinic` true ("ujian darah pra-klinik" yang dipesan lebih awal) | mana-mana | BEFORE_CLINIC: peraturan di atas digunakan, langkah klinik bergantung pada makmal |
| `pre_clinic` false | mana-mana | AFTER_CLINIC: makmal bergantung pada setiap langkah CLINIC yang masih terbuka, dan tiada klinik bergantung padanya |
| tidak dinyatakan | ya (dipesan semasa atau selepas konsultasi) | tetapan peraturan `during_consultation`: AFTER (lalai, di-seed oleh V16) atau BEFORE |
| tidak dinyatakan | tidak (dipesan lebih awal) | BEFORE_CLINIC, seperti peraturan |

`during_consultation` disunting melalui API-A03 sahaja; belum ada medan untuknya dalam skrin tetapan. Makmal selepas klinik menunggu semua langkah klinik yang terbuka pada hari itu (EC-52); pesanan pra-klinik yang tiba semasa pesakit sudah beratur di klinik tidak menarik pesakit keluar (EC-51).

### 3.2 LAST: "farmasi sentiasa terakhir"

```json
{ "station_type": "PHARMACY", "trigger": "HIS_ORDER:PRESCRIPTION", "entry_stage": "SCREENING" }
```

Langkah PHARMACY dicipta hanya apabila pencetus tiba (INV-4) dan diletakkan selepas semua langkah lain: ia `depends_on` semua langkah bukan farmasi yang belum DONE atau SKIPPED. QueueEntry-nya dicipta serta-merta dalam `entry_stage` supaya ahli farmasi boleh memulakan saringan sementara pesakit masih berada di klinik (REQ-16). RDE kedua bagi lawatan yang sama digabungkan ke dalam langkah yang sama dan menetapkan semula peringkat kepada SCREENING (EC-12).

### 3.3 CONDITIONAL: "Kaunter Hasil apabila terdapat caj"

```json
{ "insert": "BILLING", "when": "HIS_ORDER:CHARGE", "after": ["CLINIC"], "before": ["PHARMACY"], "note_en": "Follows HIS payment status" }
```

Apabila pencetus tiba, langkah BILLING dimasukkan; langkah ini `depends_on` langkah jenis `after` yang terakhir dan menjadi kebergantungan bagi setiap langkah jenis `before` (INV-5). Jika caj dibatalkan (pencetus dibatalkan) sebelum langkah tersebut ACTIVE, langkah itu menjadi CANCELLED. Cara QMS mengetahui tentang sesuatu caj ialah **OQ-06**.

### 3.4 LOAD_BALANCE: "pilih giliran yang lebih pendek"

```json
{ "among": ["LAB", "CLINIC"], "metric": "ESTIMATED_WAIT", "respect_appointment_time": true, "tie_break": "APPOINTMENT_TIME" }
```

Apabila lebih daripada satu langkah READY tanpa kebergantungan antara satu sama lain, aktifkan langkah dengan anggaran menunggu paling rendah ([02 §7](02-queue-algorithm.md)). Dengan `respect_appointment_time`, langkah yang temujanjinya lebih daripada `CHECK_IN_WINDOW_MIN` pada masa hadapan tidak dipilih selagi ada langkah lain yang tersedia. Dinilai semula setiap kali sesuatu langkah selesai.

### 3.5 VIRTUAL_QUEUE: "notifikasi pada baki 5, hold pada 90 %"

```json
{ "notify_ahead": "FIVE_LEFT_THRESHOLD", "hold_on": "HOLD_ON", "hold_off": "HOLD_OFF", "max_hold_min": "MAX_HOLD_MIN", "stations": ["*"] }
```

Membekalkan parameter per stesen yang digunakan oleh [02 §4–5](02-queue-algorithm.md). Nilai boleh menamakan pemalar (lalai fasiliti) atau nombor (override stesen).

### 3.6 FIRST: "kaunter pendaftaran sebelum yang lain"

```json
{ "station_type": "REGISTRATION", "channels": ["KIOSK", "SELF_QR"] }
```

Bagi lawatan yang mendaftar masuk melalui salah satu `channels` (semua saluran jika kosong), menambah langkah di stesen jenis `station_type`, mengutamakan stesen di lokasi pengeluaran lawatan, dan menjadikan setiap langkah lain bergantung kepadanya. Ini amalan HSI hari ini: ambil nombor, daftar di kaunter siri anda ([02 §8](02-queue-algorithm.md)), kemudian ke klinik dengan nombor yang sama. Diseed dalam keadaan **tidak aktif** (keutamaan 5); ADMIN mengaktifkannya melalui API-A03 atau skrin tetapan.

### 3.7 Susunan penilaian dan konflik

Keutamaan lalai: FIRST 5, DEPENDENCY 10, CONDITIONAL 20, LAST 30, LOAD_BALANCE 40, VIRTUAL_QUEUE 50. Peraturan tidak sekali-kali membuang langkah. Jika dua peraturan menghasilkan kitaran dalam `depends_on`, peraturan yang kemudian diabaikan bagi lawatan tersebut dan amaran admin dibangkitkan. Perubahan peraturan terpakai kepada lawatan yang didaftar masuk selepas perubahan itu; perjalanan sedia ada mengekalkan tepinya.

## 4. Memajukan perjalanan sepanjang hari

| Pencetus | Tindakan journey engine |
|---|---|
| QueueEntry → DONE | Langkah DONE. Kira semula set READY; aktifkan langkah seterusnya (LOAD_BALANCE jika beberapa); cipta entrinya; EV tracker.position dengan stesen baharu. Jika tiada langkah lagi, Lawatan → COMPLETED. |
| QueueEntry → SKIPPED/NO_SHOW | Langkah kekal ACTIVE; tiada apa-apa dimajukan. |
| RDE tiba | Cipta atau gabungkan langkah PHARMACY (§3.2). Tracker memaparkan "Farmasi ditambah". |
| Caj tiba | Masukkan langkah BILLING (§3.3). |
| Pesanan makmal tiba (MSG-04) | Tambah atau kemas kini langkah LAB dengan `origin` HIS_ORDER dan letakkannya (§3.1); jika tiada yang ACTIVE dan langkah itu READY, aktifkannya. Pesanan kedua bagi stesen yang sama digabungkan ke langkah yang sama (satu langkah bagi setiap stesen dan lawatan, INV-2); pesanan yang tiba selepas langkah LAB sudah DONE tidak membukanya semula (EC-50). Tracker memaparkan langkah makmal dan nota berpuasa. |
| Entri makmal DONE dengan `wait_for_result` | Langkah LAB DONE, tetapi langkah CLINIC yang bergantung padanya kekal PLANNED selagi mana-mana pesanan makmal aktif pesakit mempunyai `wait_for_result` dan tiada `result_ready_at`; tracker menyatakan "Sampel diambil — tunggu keputusan" (EC-53). Langkah lain maju seperti biasa. |
| Keputusan makmal sedia (MSG-09) | `result_ready_at` ditetapkan pada pesanan; set READY dikira semula dan langkah klinik menjadi ACTIVE dengan entri di bawah **nombor giliran yang sama**; tracker "Keputusan sedia — sila ke {klinik}"; EV-19 ke konsol makmal. |
| Temujanji baharu untuk hari ini (SIU^S12) selepas daftar masuk | Tambah langkah; laksanakan peraturan; jika tiada yang ACTIVE, aktifkannya. |
| Temujanji dibatalkan (SIU^S15) | Jika langkahnya PLANNED/READY → CANCELLED; jika ACTIVE → staf membuat keputusan (corak EC-07). |
| Staf *tambah stesen* (API-S13) | Tambah langkah dengan `origin` STAFF, diletakkan selepas langkah semasa melainkan staf menetapkan sebaliknya. |
| Staf *pindah* (API-S09) | Stesen langkah semasa berubah; entri TRANSFERRED dan dicipta semula ([02 §6](02-queue-algorithm.md)). |
| Stesen → CLOSED sementara langkah READY/ACTIVE | EC-07: staf memilih pemindahan atau hold; tiada pembatalan automatik. |
| Sapuan hujung hari | Lawatan dengan langkah masih terbuka → ABANDONED (EC-10). |

## 5. Tetingkap daftar masuk dan kemasukan awal

- Pesakit boleh daftar masuk dari `CHECK_IN_WINDOW_MIN` sebelum temujanji **terawal** pada hari itu (override stesen dibenarkan) sehingga stesen ditutup.
- Daftar masuk di kiosk dan daftar masuk sendiri **sebelum** tetingkap ditolak dengan waktu pembukaan ("Daftar masuk dibuka 10:30"), EC-14. Lawatan kekal PLANNED.
- Staf kaunter boleh **membenarkan kemasukan awal** (API-S14): Lawatan dicipta CHECKED_IN dengan `allow_early_by` ditetapkan dan langkah pertama diaktifkan serta-merta. Grid kaunter memaparkan baris sedemikian sebagai *Belum aktif* hanya sementara langkah masih PLANNED, iaitu apabila staf memilih untuk mendaftar tetapi tidak mengaktifkan.
- Walk-in tiada tetingkap.
- Daftar masuk sendiri melalui QR poster memerlukan tambahan bahawa QR tersebut milik stesen bagi sesuatu temujanji pada hari ini dan, jika peranti membenarkannya, lokasi di dalam geofence fasiliti ([08 §4](08-security-pdpa.md)): daftar masuk melalui lokasi (REQ-56, API-P18) menguatkuasakannya; daftar masuk tanpa lokasi diterima sebagai `location_unverified`.

## 6. Contoh terperinci (set data kanonik)

**Nur Aina (A1024)**: temujanji LAB 08:00 dan CLN-ORT 10:00. Calon {LAB-01, CLN-ORT}. DEPENDENCY → CLN-ORT depends_on LAB-01. Seq: LAB-01 (1), CLN-ORT (2). LAB-01 READY → ACTIVE, entri A1024. Makmal DONE 08:47 → CLN-ORT READY → ACTIVE, entri A1024 (nombor yang sama, skop FACILITY). 10:21 serve-complete; RDE tiba 10:19 → langkah PHARMACY dicipta pada 10:19 dalam SCREENING, menjadi READY apabila CLN-ORT DONE; peringkat READY pada 10:45 → layak; dipanggil 10:48; DONE 10:52 → Lawatan COMPLETED, jumlah 2 jam 41 minit.

**Mohd Faizal (A1030)**: temujanji CLN-EYE 09:00; caj dicatat pada 09:30 semasa konsultasi → CONDITIONAL memasukkan BIL-01 selepas CLN-EYE dan sebelum PHARMACY (belum wujud). RDE 09:32 → langkah PHARMACY depends_on BIL-01. Klinik DONE 09:35 → BIL-01 ACTIVE. Saringan farmasi berjalan secara selari.

**Walk-in**: kaunter mencipta Lawatan dengan stesen pertama CLN-MED dan kategori STANDARD; tiada temujanji; rekod HIS ditemui melalui MRN (EC-02). RDE yang tiba kemudian menambah farmasi seperti biasa.

**Dua langkah READY**: pesakit dengan CLN-MED 09:00 dan CLN-EYE 09:30 tanpa makmal. Tiada kebergantungan; LOAD_BALANCE memilih anggaran menunggu yang lebih rendah pada 08:50, tetapi `respect_appointment_time` mengekalkan CLN-EYE tidak dipilih sehingga 08:30 + tetingkap.

---
*Keperluan diliputi: REQ-15, REQ-16, REQ-17, REQ-61 (kedudukan makmal dan menunggu keputusan), REQ-05 (tetingkap), REQ-04 (walk-in, kemasukan awal), REQ-28 (permukaan konfigurasi).*
