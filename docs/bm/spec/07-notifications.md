# 07 · Notifikasi

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** saluran, jenis notifikasi dan jadual, fallback push ke SMS, templat mesej, bahasa, pemalar notifikasi, dan pengumuman suara TV (§9). Keadaan notifikasi ada dalam [01 §3.4](01-domain-model.md); pencetus *5 lagi* ada dalam [02 §5](02-queue-algorithm.md). Dilaksanakan oleh `notification-worker` ([ADR-0001](../../adr/0001-modular-monolith-two-deployables.md)).

## 1. Pemalar

| Pemalar | Lalai | Maksud |
|---|---|---|
| `SMS_FALLBACK_SEC` | 60 | Bilangan saat selepas push dihantar tanpa resit penghantaran sebelum SMS dihantar sebagai ganti |
| `SMS_MAX_CHARS` | 160 | Panjang maksimum satu templat SMS selepas penggantian pemegang tempat (satu segmen GSM-7) |
| `REMINDER_HOUR` | 09:00 | Waktu tempatan notifikasi peringatan dihantar |
| `QUIET_HOURS` | 22:00–07:00 | Tiada SMS dihantar dalam tetingkap ini kecuali CALLED (yang memang tidak berlaku di luar waktu operasi); peringatan yang tiba masanya dalam waktu senyap menunggu hingga `REMINDER_HOUR` |
| `REMINDER_TICK_SEC` | 600 | Kekerapan `qms-core` menyemak sama ada tugas peringatan sehari sebelum perlu dijalankan (§8); pemboleh ubah persekitaran `QMS_REMINDER_TICK_SEC` |
| `ANNOUNCE_GAP_MS` | 800 | Jeda senyap antara dua pengumuman TV, dan antara panggilan semula dengan ulangannya (§9) |
| `ANNOUNCE_MAX_AGE_SEC` | 60 | Panggilan yang lebih lama daripada ini apabila tiba gilirannya dalam baris pengumuman TV dilangkau, tidak disebut (§9) |

## 2. Saluran

| Saluran | Peranan | Kos | Syarat |
|---|---|---|---|
| Web Push (VAPID) | Utama (REQ-36) | Tiada | Memerlukan PushSubscription bagi lawatan atau temujanji. iOS dan iPadOS 16.4+ menghantar push hanya kepada PWA yang ditambah ke Skrin Utama, jadi ramai pengguna iPhone tidak akan mempunyai langganan. |
| SMS | Fallback dan hubungan pertama | Setiap mesej (bajet: kira-kira separuh daripada lawatan pada awal fasa pilot) | Memerlukan `Patient.phone_enc` daripada HIS atau nombor yang ditaip di kiosk atau kaunter. Dihantar melalui gateway yang diluluskan MyGovCloud (OQ-04). |
| WhatsApp | Dirancang untuk fasa kemudian | Setiap perbualan | Mati secara lalai; skema membenarkan saluran ketiga. |

Pemilihan saluran bagi setiap notifikasi: push jika langganan wujud, jika tidak SMS jika nombor telefon wujud, jika tidak SUPPRESSED (pesakit bergantung pada TV dan paparan pintu bilik, EC-13).

## 3. Jenis dan jadual

| Jenis | Pencetus | Pemasaan lalai | Peraturan saluran | Kandungan |
|---|---|---|---|---|
| REMINDER_3D | Temujanji SCHEDULED atau CONFIRMED | 3 hari sebelum pada `REMINDER_HOUR` | SMS bagi hubungan pertama (belum ada langganan lagi); push jika langganan wujud daripada lawatan terdahulu | Tarikh, bilangan temujanji, slot ketibaan, pautan pengesahan (SCR-03) |
| REMINDER_1D | Sama | 1 hari sebelum pada `REMINDER_HOUR` | Seperti di atas | Sama, lebih ringkas. **Dibina 11 Dis 2026** sebagai jenis APPOINTMENT_REMINDER, Web Push sahaja (REQ-54, §8) |
| FIVE_LEFT | Entri layak di hadapan ≤ `FIVE_LEFT_THRESHOLD` ([02 §5](02-queue-algorithm.md)) | Serta-merta, sekali bagi setiap entri | Push, jika tidak SMS | Stesen, "kira-kira N minit", pautan tracker |
| CALLED | Entri → CALLED | Serta-merta | Push; SMS hanya jika tiada langganan **dan** kehadiran = VIRTUAL | Nombor giliran, bilik atau kaunter |
| RECALLED | Entri → CALLED sekali lagi | Serta-merta | Seperti CALLED | Sama, "panggilan kedua" |
| RESCHEDULE_ACK | API-P10 | Serta-merta | Saluran yang sama dengan permohonan diterima | "Permohonan diterima; klinik akan menghubungi anda" |
| VISIT_DONE | Lawatan → COMPLETED | Serta-merta | Push sahaja | Pautan ringkasan (SCR-06) |

Notifikasi CALLED atau RECALLED menjadi CANCELLED jika entri mencapai SERVING sebelum ia dihantar. Semua jenis menjadi CANCELLED apabila Lawatan mencapai keadaan terminal.

## 4. Logik fallback

```
send(n):
  if n.channel == PUSH:
      deliver via Web Push; mark SENT
      if no delivery receipt within SMS_FALLBACK_SEC and phone exists:
          create n' = copy(n, channel=SMS, fallback_of=n); mark n FAILED; send(n')
  elif n.channel == SMS:
      deliver via gateway; mark SENT; DELIVERED on gateway receipt; FAILED on gateway error (no further fallback)
```

Langganan push yang mengembalikan 404 atau 410 daripada perkhidmatan push dipadamkan dan pesakit dianggap tidak melanggan bagi baki lawatan tersebut. Tracker memaparkan "Tiada notifikasi? Kami akan menghantar SMS sebagai sandaran" (SCR-04).

## 5. Templat

Templat dikonfigurasi mengikut jenis dan bahasa dalam SCR-20 (API-A05) dan dijana oleh worker.

| Peraturan | Perincian |
|---|---|
| Pemegang tempat (placeholder) | `{count}`, `{date}`, `{time}`, `{slot}`, `{station}`, `{room}`, `{ticket}`, `{ahead}`, `{eta}`, `{link}`, `{facility}`. Tiada pemegang tempat bagi nama, MRN, IC, diagnosis atau ubat. |
| Panjang | Selepas penggantian, SMS mesti muat dalam `SMS_MAX_CHARS`; editor memaparkan kiraan dengan nilai realistik terpanjang dan menolak penyimpanan templat yang lebih panjang. Pautan menggunakan bentuk tracker pendek (`/t/<token>`). |
| Privasi | Templat tidak sekali-kali menyebut nama pesakit, diagnosis atau ubat (REQ-37). Nama stesen dibenarkan (ia terdapat pada slip temujanji). |
| Bahasa | Templat BM dan EN wajib bagi setiap jenis dan merupakan satu-satunya bahasa (REQ-14; Mandarin dan Tamil dikeluarkan daripada skop pada 11 Dis 2026, keputusan pengguna). Bahasa diambil daripada pilihan di kiosk, tetapan PWA, atau lalai kepada BM. |
| Pengirim | ID pengirim SMS ialah ID berdaftar fasiliti; push memaparkan nama dan ikon fasiliti. |

Peringatan 3 hari BM lalai (daripada prototaip):

> Hospital Sultan Ismail: Anda ada {count} temujanji pada {date}. Sila tiba {slot}. Sahkan: {link}

Teks peringatan sehari sebelum yang dibina (REQ-54; ditetapkan dalam `PushMessages` worker sehingga editor templat API-A05 wujud):

| Kes | BM | EN |
|---|---|---|
| Satu temujanji esok, pautan daftar masuk sendiri | Peringatan: temujanji anda di Klinik Ortopedik esok jam 09:30. Daftar masuk dari telefon: {link} | Reminder: your appointment at Klinik Ortopedik is tomorrow at 09:30. Check in from your phone: {link} |
| Beberapa temujanji | Peringatan: 3 temujanji anda esok, yang pertama di Klinik Ortopedik jam 09:30. … | Reminder: you have 3 appointments tomorrow, the first at Klinik Ortopedik at 09:30. … |
| Tarikh selain esok (dijalankan melalui API-A23 bagi tarikh kemudian) | "esok" / "tomorrow" digantikan dengan tarikh | |
| Tiada lokasi daftar masuk sendiri yang aktif (pautan LANDING) | … Buka aplikasi giliran: {link} | … Open the queue app: {link} |

Tajuk push: "Peringatan temujanji" / "Appointment reminder". **Isu diketahui:** teks BM dengan pautan penuh `/daftar?lokasi=…&kod=…` ialah 162 aksara, melebihi `SMS_MAX_CHARS`; ia tidak menjadi masalah bagi push, tetapi peringatan SMS memerlukan pautan pendek (seperti `/t/<token>` bagi penjejak) sebelum saluran SMS membawa peringatan.

## 6. Penghantaran dan operasi

- Worker menggunakan acara outbox (`entry.called`, `five_left`, `visit.completed`, upsert temujanji) daripada RabbitMQ dan menjadualkan baris Notification; penjadual menghantar baris yang tiba masanya setiap 10 s.
- Cubaan semula: push 2 cubaan; SMS 3 cubaan dengan backoff; kemudian FAILED dengan ralat pembekal disimpan.
- Resit: Web Push tidak mempunyai resit penghantaran daripada pelayar; PWA mengakui penerimaan dengan memanggil strim API-P04 atau `POST /public/visits/{token}/ack` yang ringan apabila ia memaparkan notifikasi. Resit SMS datang daripada callback gateway.
- Metrik: `notifications_total{kind,channel,status}`, `notification_fallback_total`, `sms_cost_estimate` (bilangan × harga seunit yang dikonfigurasi dalam SCR-20).
- Report kos: SCR-17 *Notifikasi dan kos SMS* menggunakan metrik ini.

**Dibina 11 Dis 2026 (Web Push sahaja; SMS dan CAS ditangguhkan):** qms-core memiliki `push_subscription` dan log `notification` (modul `notification`, API-P07, API-I02/I03, log di `GET /admin/notifications`); `PushProvider` dalam notification-worker menggunakan `tracker.called`, `entry.recalled`, `qms.notify.five_left` dan `qms.visit.completed`, membaca langganan lawatan melalui kunci integrasi, menghantar push yang ditandatangani VAPID dan disulitkan (pustaka `nl.martijndwars:web-push`) dengan bentuk muatan service worker Angular (`notification.data.onActionClick` membuka penjejak) dan melaporkan SENT / FAILED / GONE; kunci peribadi VAPID hanya dalam worker (`QMS_VAPID_*`); butang penjejak "Hidupkan notifikasi" melanggan dengan `SwPush`. Teks: `PushMessages` (BM/EN, tiket dan stesen sahaja). Cubaan semula dan sandaran SMS: belum.

## 7. Kawalan pesakit

- Menghidupkan notifikasi ialah satu butang pada SCR-03 dan SCR-04 (REQ-36); tiada akaun, maka mematikannya bermaksud menutup PWA atau membalas STOP kepada pengirim SMS (senarai keluar (opt-out) gateway dihormati bagi peringatan, bukan bagi CALLED semasa lawatan).
- Telefon pendamping: staf kaunter boleh merekodkan nombor pendamping bagi lawatan tersebut (API-S11); nombor itu menerima notifikasi yang sama seperti yang akan diterima pesakit.
- Pautan peneman (REQ-57, dibina 11 Dis 2026): peneman yang mengikuti tiket melalui pautan peneman boleh menekan "Hidupkan notifikasi" pada telefonnya sendiri (API-P07 dengan token peneman); langganan itu menerima notifikasi push lawatan (FIVE_LEFT, CALLED, RECALLED, VISIT_DONE) dan membuka pautan peneman, dikira dalam had 5 langganan lawatan, dan dipadam apabila pesakit membatalkan pautan itu. API-I02 menanda langganan sebegini `companion: true`, dan worker kemudian menghantar VISIT_DONE sebagai "Lawatan pesakit telah selesai. Terima kasih." / "The patient's visit is complete. Thank you." tanpa ajakan penilaian, yang tidak boleh ditindak oleh peneman (API-P11 menolak token peneman); jenis lain menggunakan teks pesakit (ditutup 11 Dis 2026).
- Peringatan temujanji (REQ-54) ialah pilihan berasingan pada skrin menunggu dan skrin selesai penjejak: "Ingatkan saya untuk temujanji akan datang" mendaftarkan langganan peringkat pesakit (API-P17) dan "Matikan peringatan" membuangnya bagi pelayar ini. Notifikasi lawatan dan peringatan boleh dihidupkan atau dimatikan secara berasingan.

## 8. Peringatan temujanji sehari sebelum (dibina 11 Dis 2026)

REQ-54; bahagian satu hari REQ-02 melalui Web Push sahaja. Dimiliki oleh modul `notification` dalam `qms-core` (`ReminderService`, migrasi V12) dan dihantar oleh `notification-worker`.

**Langganan.** Peringatan mesti sampai ke telefon sebelum lawatan esok didaftar masuk, maka ia tidak boleh menggunakan PushSubscription lawatan. Di penjejak pesakit memilih untuk menerimanya; PWA menghantar langganan pelayar bersama token lawatan kepada API-P17, dan `qms-core` menyimpan PatientPushSubscription terhadap pesakit lawatan itu ([01 §2.3](01-domain-model.md)): maksimum 5 bagi setiap pesakit, satu baris bagi setiap pesakit dan endpoint (satu telefon boleh menerima peringatan bagi beberapa pesakit, cth. ibu bapa dan anak). Pelayar tidak pernah melihat id pesakit.

**Tugas.**

1. Setiap `REMINDER_TICK_SEC` tugas menyemak jam fasiliti. Ia dijalankan apabila `Facility.reminders_enabled` bernilai true, masa sudah pada atau selepas `REMINDER_HOUR` dan di luar `QUIET_HOURS`; tarikh sasaran ialah esok.
2. Ia memilih temujanji esok berstatus SCHEDULED atau CONFIRMED yang pesakitnya mempunyai lawatan PLANNED bagi tarikh itu, dan mengumpulkannya mengikut pesakit: satu peringatan bagi setiap pesakit yang menyebut temujanji **paling awal** (klinik dan masa) dan bilangan temujanji.
3. ReminderSent adalah unik bagi setiap pesakit, tarikh dan jenis, maka semakan berikutnya dan larian manual tidak pernah menghantar dua kali (`already_sent` dalam hasil API-A23).
4. Pautan ialah halaman daftar masuk sendiri `/daftar?lokasi=…&kod=…` ([13](13-self-payment.md), API-A21) bagi lokasi pengeluaran klinik itu (lalai fasiliti, REG-MAIN di HSI) apabila lokasi itu aktif (`link_kind` DAFTAR); jika tidak, halaman utama aplikasi pesakit (LANDING).
5. Ia menulis baris ReminderSent (tiada nama, MRN atau telefon) dan mesej outbox `qms.notify.appointment_reminder` tanpa stesen dan tanpa lawatan, maka ia tidak sampai ke mana-mana strim SSE. Muatan: id peringatan, tarikh perkhidmatan, masa temujanji, bilangan temujanji, nama klinik (ms, en), nama fasiliti, pautan, jenis pautan dan bilangan langganan pesakit; tiada data peribadi.
6. Pada semakan yang sama, langganan pesakit yang tidak digunakan melebihi tempoh pengekalan dalam [08 §7](08-security-pdpa.md) dibuang.

Pentadbir boleh menjalankan tugas bagi sesuatu tarikh serta-merta dan menyenaraikan apa yang dihantar bersama hasil penghantaran (API-A23); larian dalam `QUIET_HOURS` ditolak melainkan diatasi secara jelas.

**Penghantaran.** Worker membaca langganan melalui API-I04, menjana teks dalam bahasa setiap langganan (§5), dan menghantar Web Push dengan tag `reminder-<id>` (ulangan menggantikan, bukan bertindan) dan tempoh hayat 1 hari. Ia melaporkan setiap hasil melalui API-I03 menggunakan `reminder_id`: SENT menetapkan `last_used_at` langganan; GONE, atau lima FAILED berturut-turut, memadam langganan peringkat pesakit. Peringatan bagi pesakit tanpa langganan dilaporkan SUPPRESSED dan ditulis sebagai satu baris LOG (`LogProvider`), tanpa identiti.

**Ditangguhkan:** peringatan SMS (memerlukan gateway, OQ-04, dan pautan pendek, §5), peringatan 3 hari REMINDER_3D dengan pengesahan dan penjadualan semula (SCR-03), tetapan jadual dan templat dalam SCR-20 (API-A05; satu-satunya suis hari ini ialah `reminders_enabled`), dan cubaan semula push.

## 9. Pengumuman suara di TV (dibina 11 Dis 2026)

REQ-55; bahagian audio REQ-14 dan REQ-25. Dibina dalam `frontend/apps/tv-display` (`src/app/audio`); tiada perubahan pelayan.

| Topik | Tingkah laku |
|---|---|
| Pencetus | Setiap `display.announce` (EV-08) yang mengikuti `entry.called` (EV-03) atau `entry.recalled` (EV-04) pada strim TV (API-D04) |
| Ayat | Bunyi loceng, kemudian BM, kemudian EN: "Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8." / "Number C, 0, 0, 0, 2. Please go to Counter 8." Aksara tiket dibaca satu demi satu; nombor bilik dan kaunter 0–20 ialah perkataan penuh, 21–99 puluhan ditambah sa, nombor lebih besar digit demi digit; label selain "Bilik/Room n" atau "Kaunter/Counter n" memerlukan klip `place:<label>` |
| Klip | Disambung dengan Web Audio daripada `apps/tv-display/public/audio` (`manifest.json`): bagi setiap bahasa 58 klip (`number`, `go-to`, `room`, `counter`, `letter-a`..`letter-z`, `num-0`..`num-20`, `num-30`..`num-90`) dan satu `chime` yang dikongsi |
| Sandaran | Jika klip yang diperlukan oleh sesuatu ayat tiada, ayat itu disebut dengan SpeechSynthesis pelayar; BM memerlukan suara `ms-*` dan dilangkau jika peranti tidak memilikinya |
| Baris | Pengumuman tidak pernah bertindih; `ANNOUNCE_GAP_MS` di antaranya; panggilan yang lebih lama daripada `ANNOUNCE_MAX_AGE_SEC` apabila tiba gilirannya dilangkau (cth. selepas ulang main semasa sambung semula); panggilan semula dimainkan dua kali; panggilan yang sama dibaris dua kali dimainkan sekali |
| Tetapan setiap TV | Parameter URL `?audio=on\|off` dan `?voice=both\|ms\|en\|en,ms` (susunan bahasa) |
| Autoplay | Apabila pelayar menyekat bunyi, lapisan "Hidupkan bunyi" meminta satu sentuhan; pilihan disimpan dalam pelayar (kunci `localStorage` `hqs.tv.sound`). TV mod kiosk memulakan Chrome dengan `--autoplay-policy=no-user-gesture-required` supaya sentuhan tidak diperlukan ([09 §7](09-nfr-operations.md)) |
| Skrin | Footer memaparkan ayat yang sedang disebut |
| Luar talian | Service worker menyimpan cache `/audio/**`, maka klip dimainkan semasa rangkaian terputus (NFR-09) |

**Klip pemegang tempat.** Klip dalam repositori adalah sintetik (Windows SAPI; BM disebut oleh suara Inggeris daripada ejaan fonetik) dan `manifest.json` menandanya `placeholder`; ia tidak boleh digunakan secara langsung. HSI mesti merakam klip sebenar; senarai dan peraturan rakaman ada dalam `apps/tv-display/public/audio/README.md` (pemilik: OQ-29).

**Had:** endpoint klip API-D08 dan `clip_ids` dalam EV-08 tidak digunakan; tiada cache audio pada nod pinggir; nama klinik tidak disebut melainkan klip `place:<label>` ditambah; melangkau panggilan lapuk bergantung pada jam yang diselaraskan dengan NTP (NFR-18); bunyi datang daripada setiap peranti TV, maka setiap satu daripada empat zon audio patut mempunyai satu TV dengan audio dihidupkan dan yang lain ditetapkan `?audio=off`.

---
*Keperluan diliputi: REQ-02, REQ-08 (bahagian notifikasi), REQ-09 (push), REQ-14 (bahasa), REQ-29, REQ-36, REQ-37 (privasi templat), REQ-54 (peringatan sehari sebelum), REQ-55 (pengumuman suara), REQ-57 (push peneman).*
