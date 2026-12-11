# 07 · Notifikasi

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** saluran, jenis notifikasi dan jadual, fallback push ke SMS, templat mesej, bahasa, dan pemalar notifikasi. Keadaan notifikasi ada dalam [01 §3.4](01-domain-model.md); pencetus *5 lagi* ada dalam [02 §5](02-queue-algorithm.md). Dilaksanakan oleh `notification-worker` ([ADR-0001](../../adr/0001-modular-monolith-two-deployables.md)).

## 1. Pemalar

| Pemalar | Lalai | Maksud |
|---|---|---|
| `SMS_FALLBACK_SEC` | 60 | Bilangan saat selepas push dihantar tanpa resit penghantaran sebelum SMS dihantar sebagai ganti |
| `SMS_MAX_CHARS` | 160 | Panjang maksimum satu templat SMS selepas penggantian pemegang tempat (satu segmen GSM-7) |
| `REMINDER_HOUR` | 09:00 | Waktu tempatan notifikasi peringatan dihantar |
| `QUIET_HOURS` | 22:00–07:00 | Tiada SMS dihantar dalam tetingkap ini kecuali CALLED (yang memang tidak berlaku di luar waktu operasi); peringatan yang tiba masanya dalam waktu senyap menunggu hingga `REMINDER_HOUR` |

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
| REMINDER_1D | Sama | 1 hari sebelum pada `REMINDER_HOUR` | Seperti di atas | Sama, lebih ringkas |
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
| Bahasa | Templat BM dan EN wajib; Mandarin dan Tamil pilihan bagi setiap jenis. Bahasa diambil daripada pilihan di kiosk, tetapan PWA, atau lalai kepada BM. |
| Pengirim | ID pengirim SMS ialah ID berdaftar fasiliti; push memaparkan nama dan ikon fasiliti. |

Peringatan 3 hari BM lalai (daripada prototaip):

> Hospital Sultan Ismail: Anda ada {count} temujanji pada {date}. Sila tiba {slot}. Sahkan: {link}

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

---
*Keperluan diliputi: REQ-02, REQ-08 (bahagian notifikasi), REQ-09 (push), REQ-14 (bahasa), REQ-29, REQ-36, REQ-37 (privasi templat).*
