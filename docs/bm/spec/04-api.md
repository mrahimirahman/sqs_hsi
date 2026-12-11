# 04 · API

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** permukaan REST `qms-core` mengikut pemanggil, model pengesahan, model ralat, dan katalog Server-Sent Event (SSE). Endpoint dirujuk daripada [06-screens.md](06-screens.md) melalui `API-Xnn`; event melalui `EV-nn`. Topik mesej antara servis terdapat dalam [05-his-integration.md](05-his-integration.md).

## 1. Konvensyen

| Topik | Peraturan |
|---|---|
| Laluan asas | `/api/v1`; perubahan yang memecahkan keserasian pergi ke `/api/v2` di belakang gateway |
| Format | JSON (UTF-8); cap masa ISO 8601 dengan ofset (`2026-12-08T09:41:00+08:00`); id ialah UUID kecuali nombor giliran dan MRN |
| Ralat | RFC 9457 `application/problem+json` dengan `type`, `title`, `status`, `detail`, `code` (§7) dan `instance` (id permintaan) |
| Perintah | Setiap POST yang mengubah keadaan menerima `Idempotency-Key` (UUID). Ulangan dengan kunci yang sama memulangkan respons pertama; badan yang berbeza di bawah kunci yang sama → 422 `IDEMPOTENCY_MISMATCH`. Kunci sah selama 24 jam. |
| Senarai | `?page=&size=` (lalai 50, maksimum 200) dengan `X-Total-Count`; penapis sebagai parameter query |
| Had kadar | Per token atau kunci peranti; 429 dengan `Retry-After`. Endpoint carian awam dihadkan dengan lebih ketat (§2, [08](08-security-pdpa.md)) |
| Bahasa | `Accept-Language` (`ms`, `en`, `zh`, `ta`) memilih rentetan paparan dalam respons |
| Audit | Setiap perintah staf dan admin menulis AuditLog dalam transaksi yang sama (INV-10) |
| OpenAPI | Kontrak diterbitkan daripada `backend/qms-api/openapi.yaml`; fail ini ialah ringkasan untuk bacaan manusia dan mesti selari dengannya |

## 2. Model pengesahan

| Pemanggil | Kelayakan | Awalan laluan | Nota |
|---|---|---|---|
| Pesakit (PWA, pautan SMS, QR kiosk) | Token legap (opaque) `pt_…` sebagai `Authorization: Bearer` atau segmen laluan; skop VISIT atau APPOINTMENT; tamat tempoh `TOKEN_EXPIRY` | `/public/**` | Tiada akaun (REQ-13). Endpoint carian tanpa token dihadkan kadar mengikut IP dan fasiliti. |
| Peranti (kiosk, TV, pintu, edge) | `X-Device-Key` (per peranti, boleh diputar, disimpan dalam bentuk hash) + senarai benarkan IP fasiliti | `/device/**` | Peranti hanya melihat data stesennya sendiri. |
| Staf (skrin Vaadin 7, staff-web sementara) | JWT yang dikeluarkan oleh QMS selepas pengesahan tiket CAS 3.6 (API-S19); peranan COUNTER, CLINIC, PHARMACY, ADMIN, MANAGEMENT; claim `station_ids` | `/staff/**`, `/admin/**` | Walking skeleton menggunakan log masuk dev API-S20 ([ADR-0009](../../adr/0009-cas-to-internal-jwt.md)). |
| Pelayan HIS (qms-client di dalam HIS) | Akaun servis client-credentials + senarai benarkan IP kepada pelayan HIS; identiti staf yang bertindak dibawa dalam `X-Acting-User` daripada sesi CAS dan ditulis ke log audit | `/staff/**` | REQ-35. |
| his-adapter, notification-worker | mTLS dalaman / client credentials | `/integration/**`, RabbitMQ | Tidak didedahkan melalui gateway awam. |

## 3. Endpoint awam (pesakit)

| Id | Kaedah & laluan | Tujuan | Permintaan → respons | Skeleton |
|---|---|---|---|---|
| API-P01 | `POST /public/appointments/lookup` | Daftar masuk sendiri melalui QR poster, langkah 1 (REQ-05, SCR-10): lokasi dan kod poster serta MRN atau IC yang ditaip pesakit | `{location_code, poster_code, mrn \| ic, language}` → `{lookup_token(APPOINTMENT, hari yang sama), patient{masked_name}, appointments_today[], eligible, opens_at, already_checked_in, tracker_token?, priority_category, series, redirect, declarable_categories[], location{code, name_ms, name_en, self_payment}}`; 403 kod poster salah; 404 tiada temujanji hari ini; 429 selepas 5 cubaan gagal per IP per jam | ★ |
| API-P02 | `POST /public/check-in` | Daftar masuk dengan token temujanji atau payload QR kiosk (REQ-03, REQ-05) | `{token \| qr_payload, presence, language}` → `201 {visit_id, ticket, tracker_token, journey[]}`; 409 sudah daftar masuk (memulangkan token tracker sedia ada); 425 sebelum tetingkap `{opens_at}` (EC-14) | ★ |
| API-P03 | `GET /public/visits/{token}` | Snapshot tracker (REQ-07) | → `{ticket, status, current{station, position, ahead, estimate_min, now_calling}, journey[{station, status, times}], presence, notifications{push_subscribed}}` | ★ |
| API-P04 | `GET /public/visits/{token}/stream` | Kemas kini langsung tracker | SSE: EV-09, EV-10, EV-11, EV-13 | ★ |
| API-P05 | `POST /public/visits/{token}/presence` | *Saya di sini* / *Tunggu di tempat lain* (REQ-08); tahanan virtual queue stesen dinilai semula ([02 §4](02-queue-algorithm.md)) | `{presence: PHYSICAL \| VIRTUAL}` → 200 `{visit_id, presence}` | ★ |
| API-P06 | `POST /public/visits/{token}/on-my-way` | Akui panggilan (REQ-09) | → 200; `on_my_way_at` pada baris staf | ★ |
| API-P07 | `GET /public/push/config`, `POST` / `DELETE /public/visits/{token}/push-subscription` | Web Push (REQ-36): kunci awam VAPID, kemudian daftar atau segarkan langganan pelayar (maksimum 5 bagi setiap lawatan), atau matikan | `{endpoint, keys{p256dh, auth}, language}` → 201 (baharu) / 200 (disegarkan) `{subscription_id}`; DELETE `{endpoint}` → 204 | ★ |
| API-P08 | `GET /public/appointments/{token}` | *Temujanji saya* (REQ-06) | → `[{date, items[{time, station, status}], confirmation, check_in_opens_at}]` | Pilot |
| API-P09 | `POST /public/appointments/{token}/confirm` | *Saya akan hadir* (REQ-02) | → 200 | Pilot |
| API-P10 | `POST /public/appointments/{token}/reschedule-request` | *Mohon tarikh baharu* (REQ-02) | `{reason?}` → 202; staf HIS bertindak dalam HIS | Pilot |
| API-P11 | `POST /public/visits/{token}/feedback` | Penilaian selepas lawatan (REQ-10) | `{score 1–5, comment?}` → 201; 409 `FEEDBACK_EXISTS` (satu bagi setiap lawatan) | ★ |
| API-P12 | `GET /public/tickets?facility&station&number` | *Cari nombor giliran saya* (REQ-11): posisi giliran sahaja | → `{ticket, station, status, ahead, estimate_min}`; tidak sekali-kali token atau nama | Pilot |
| API-P13 | `GET /public/payments/{intentId}`, `GET …/return` | Status bayaran untuk telefon (tiada data pesakit); pengembalian mendarat di penjejak sebaik nombor wujud | → `{intent_id, state, amount, exempt, receipt_no}`; return → 302 | ★ |
| API-P16 | `POST /public/tickets/recover` | Pulihkan pautan tracker yang hilang | `{facility, station, number, ic_last4 \| mrn}` → `{tracker_token}`; 5 cubaan per jam per IP ([08](08-security-pdpa.md)) | Pilot |
| API-P14 | `GET /public/facilities` | Direktori (REQ-12) | → `[{code, name, type, services[], hours, phone, map_url}]` | Kemudian |
| API-P15 | `POST /public/self-checkin` | Daftar masuk sendiri melalui QR poster, langkah 2 (REQ-05, REQ-41): daftar masuk, membayar di telefon jika lokasi mengutip fi ([13](13-self-payment.md)) | `{lookup_token, location_code, poster_code, language, declared_categories[]}` → 202 `{payment{intent_id, state, amount, pay_url, …}}` semasa pesakit membayar (telefon membuka `pay_url`; API-P13 `/return` mendarat di penjejak), 201 `{payment, visit_id, ticket, journey[], tracker_token, tracker_url, series}` jika dikecualikan atau lokasi tidak mengutip fi; 409 `COUNTER_REQUIRED` / `ALREADY_CHECKED_IN` / `REDIRECT`; 425 sebelum tetingkap | ★ |

## 4. Endpoint peranti

| Id | Kaedah & laluan | Tujuan | Permintaan → respons | Skeleton |
|---|---|---|---|---|
| API-D01 | `POST /device/kiosk/identify` | Baca MyKad, QR atau MRN yang ditaip (REQ-03) | `{mykad{ic, name} \| qr_payload \| mrn}` → `{patient{masked_name, mrn}, appointments_today[], eligible, opens_at?, priority_flags}` | ★ (mrn, qr) |
| API-D02 | `POST /device/kiosk/check-in` | Cipta Lawatan daripada kiosk | `{identify_ref, language, print: bool}` → `201 {visit_id, ticket, journey[], tracker_url, print_payload}`; 409 / 425 seperti API-P02 | ★ |
| API-D03 | `POST /device/kiosk/send-link` | *Hantar pautan ke telefon* | `{visit_id, phone?}` → 202 (SMS melalui notification-worker) | Pilot |
| API-D04 | `GET /device/displays/{deviceId}/stream` | Suapan langsung TV (REQ-25) | SSE: EV-01, EV-02, EV-03, EV-04, EV-07, EV-08, EV-12, EV-13 bagi stesen peranti tersebut | ★ |
| API-D05 | `GET /device/displays/{deviceId}/snapshot` | Fallback polling TV (5–10 s) | → `{now_calling[], recent[], stations[]}` | ★ |
| API-D06 | `GET /device/doors/{servicePointId}/stream` | Paparan pintu bilik (REQ-26) | SSE: EV-03, EV-04, EV-05, EV-06, EV-13 | ★ |
| API-D07 | `GET /device/doors/{servicePointId}/snapshot` | Fallback polling paparan pintu bilik | → `{current, next[3], service_point}` | ★ |
| API-D08 | `GET /device/audio/clips/{clipId}` | Klip pengumuman untuk cache edge (REQ-25) | → audio/ogg | Pilot |
| API-D09 | `POST /device/heartbeat` | Status peranti untuk monitor, setiap 60 saat; dalam talian selama 90 saat selepasnya | `{version, online_since, errors[]}` → 200 `{device_id, server_time, status}` | ★ |
| API-D10 | `POST /device/kiosk/self-checkin` | Daftar masuk sendiri dengan bayaran (REQ-39..41, [13](13-self-payment.md)): HIS-01 membuka encounter; fi sifar → nombor; jika tidak, halaman iPayment | `{identify_ref, language, declared_categories[]}` → `201 {payment, visit_id, ticket, journey[], tracker_token, tracker_url, issued_at, series}` atau `202 {payment{intent_id, state, amount, pay_url, qr_payload, expires_at}}`; 409 `ALREADY_CHECKED_IN` / `COUNTER_REQUIRED` / `SELF_PAYMENT_OFF`; 425 | ★ (HIS tiruan, iPayment tiruan) |
| API-D11 | `GET /device/kiosk/payments/{intentId}` | Polling semasa pesakit membayar; menyemak semula gerbang | → seperti API-D10 | ★ |
| API-D12 | `POST /device/kiosk/payments/{intentId}/cancel` | Pesakit berputus asa di kiosk | → seperti API-D10 | ★ |
| API-X01 | `POST /payments/ipayment/callback` | Pemberitahuan iPayment yang ditandatangani; `X-IPayment-Signature` = HMAC-SHA256 badan; disahkan dengan semakan semula status sebelum HIS-02 | → `{received, state}`; 403 tandatangan salah | ★ (tiruan) |

Payload paparan mematuhi INV-9: nombor giliran, stesen, titik servis, kod bahasa; tiada yang lain.

## 5. Endpoint staf dan admin

### 5.1 Sesi

| Id | Kaedah & laluan | Tujuan | Skeleton |
|---|---|---|---|
| API-S19 | `POST /auth/cas` | Tukar tiket servis CAS 3.6 kepada JWT QMS (REQ-24) | Pilot |
| API-S20 | `POST /auth/dev-login` | Log masuk pembangunan tempatan; dinyahaktifkan di luar profil `dev` | ★ |
| API-S18 | `GET /staff/me` | Identiti, peranan, stesen | ★ |

### 5.2 Perintah giliran

| Id | Kaedah & laluan | Tujuan | Permintaan → respons | Skeleton |
|---|---|---|---|---|
| API-S01 | `GET /staff/stations/{stationId}/queue` | Giliran tersusun dengan kelayakan, label, perjalanan (REQ-21) | → `{station, counts{waiting, called, done, no_show, priority}, entries[{entry_id, ticket, patient{masked_name \| name, age, sex, mrn}, category, status, eligible, reason?, appointment_at, waiting_min, journey[], pharmacy_stage?}]}` | ★ |
| API-S02 | `GET /staff/stations/{stationId}/stream` | Giliran langsung (Vaadin @Push atau staff-web) | SSE: EV-01..EV-07, EV-12, EV-13, EV-14 | ★ |
| API-S03 | `POST /staff/service-points/{spId}/call-next` | Panggil entri layak yang pertama ([02 §6](02-queue-algorithm.md)) | → `200 {entry}`; 204 tiada yang layak; 409 titik servis sibuk | ★ |
| API-S04 | `POST /staff/entries/{entryId}/recall` | Recall | → `{entry}`; 409 `MAX_CALLS` dicapai melainkan `override: true` (peranan) | ★ |
| API-S05 | `POST /staff/entries/{entryId}/skip` | Skip | → `{entry}` | ★ |
| API-S06 | `POST /staff/entries/{entryId}/no-show` | Tanda no-show | → `{entry}` | ★ |
| API-S07 | `POST /staff/entries/{entryId}/serve-start` | Mula melayan | → `{entry}` | ★ |
| API-S08 | `POST /staff/entries/{entryId}/serve-complete` | Selesai; perjalanan dimajukan ([03 §4](03-journey-rules.md)) | → `{entry, next_step?}` | ★ |
| API-S09 | `POST /staff/entries/{entryId}/transfer` | Pindah ke stesen lain (EC-08): entri menjadi TRANSFERRED, langkahnya SKIPPED, langkah STAFF di sasaran terus ACTIVE | `{target_station_id, keep_position: bool}` → `{new_entry}`; 409 `STATION_CLOSED` / `STATE_CONFLICT` | ★ |
| API-S10 | `POST /staff/visits/{visitId}/mark-urgent` | Arahan doktor: susunan U (REQ-18, EC-19) | `{reason}` → 200 `{visit_id, urgent}`; peranan CLINIC (403 jika tidak); diaudit | ★ |
| API-S21 | `POST /staff/visits/{visitId}/category` | Tukar kategori keutamaan lawatan, cth. kepada STANDARD apabila tiada kad ditunjukkan (EC-23); nombor dan siri kekal, entri WAITING menerima pemberat baharu | `{category, reason}` → `{visit_id, ticket, series, category}`; operator stesen entri aktif atau ADMIN | ★ (dibina 9 Dis) |
| API-S22 | `POST /staff/stations/{stationId}/arrivals` | Merekod ketibaan daripada QR tiket yang diimbas di kaunter, atau nombor tiket yang ditaip (REQ-43, [02 §10](02-queue-algorithm.md)); idempoten | `{qr_payload}` → `200 {entry, first_arrival, arrived_at, position{ahead, estimate_min}}`; 404 tidak dikenali; 409 `NOT_AT_STATION` / `NOT_CHECKED_IN` / `VISIT_COMPLETED`; 410 tamat tempoh | ★ |
| API-S17 | `POST /staff/pharmacy/entries/{entryId}/stage` | Saringan → Penyediaan → Sedia (REQ-23) | `{stage}` → `{entry}`; READY menjadikan entri layak | ★ |

Kaunter farmasi memanggil API-S03 pada titik servis masing-masing; hanya entri READY yang layak.

### 5.3 Kaunter

| Id | Kaedah & laluan | Tujuan | Permintaan → respons | Skeleton |
|---|---|---|---|---|
| API-S11 | `POST /staff/visits` | Daftar masuk di kaunter, kemasukan awal atau walk-in (REQ-04, REQ-22); lokasi kaunter menentukan siri | `{mrn \| ic, priority_category?, first_station_id?, walk_in: bool, allow_early: bool, presence?, language?, series_override?}` → `201` CheckInResponse dengan `print_payload`; 409 `ALREADY_CHECKED_IN`; peranan COUNTER atau CLINIC. `companion_phone` berpindah ke API-S15 | ★ |
| API-S12 | `GET /staff/visits?q=&station=&status=&category=&language=` | Grid pesakit dalam hospital (SCR-12) | → sehingga 200 baris `{visit_id, ticket, series, status, priority_category, urgent, patient, current_station, entry_status, waiting_min, presence, opened_at, journey[]}`, terbaharu dahulu; `q` memadankan tiket, MRN atau nama | ★ |
| API-S13 | `POST /staff/visits/{visitId}/steps` | Tambah langkah STAFF ke perjalanan (EC-03, EC-08): NEXT diaktifkan sebaik stesen semasa selesai, LAST menunggu semuanya | `{station_id, position: NEXT \| LAST}` → `{visit_id, journey[]}`; 409 `STEP_EXISTS` / `STATION_CLOSED` | ★ |
| API-S14 | `POST /staff/visits/{visitId}/allow-early` | Aktifkan sebelum tetingkap (REQ-05, EC-14): lawatan PLANNED didaftar masuk oleh kaunter; yang sudah daftar masuk dilepaskan langkah seterusnya | → `{visit_id, journey[]}` | ★ |
| API-S15 | `POST /staff/visits/{visitId}/send-link` | Hantar atau hantar semula SMS tracker | `{phone?}` → 202 | Pilot |
| API-S16 | `POST /staff/entries/{entryId}/print` | Payload cetakan nombor giliran | → `{ticket, journey[], qr_url, issued_at}` | Pilot |

### 5.4 Admin (peranan ADMIN; MANAGEMENT untuk bacaan KPI dan laporan)

| Id | Kaedah & laluan | Tujuan | Skeleton |
|---|---|---|---|
| API-A01 | `GET/POST/PUT /admin/facilities[/{id}]` | Konfigurasi fasiliti | Pilot (data benih) |
| API-A02 | `GET /admin/stations`, `PUT /admin/stations/{id}/service-points/{sp}` (label, buka/tutup, serve-start tersirat, siri yang dipanggil); cipta dalam pilot | Stesen dan titik servis (REQ-28, REQ-38) | ★ (dibina 8 Dis) |
| API-A03 | `GET /admin/rules`, `PUT /admin/rules/{id}` (aktif, keutamaan, config, nota) | Peraturan perjalanan termasuk FIRST ([03](03-journey-rules.md)) | ★ (dibina 8 Dis) |
| API-A04 | `GET /admin/priority-categories`, `PUT /admin/priority-categories/{code}` | Peraturan kategori dan pemberat (REQ-18, [02 §8.5](02-queue-algorithm.md)) | ★ (dibina 8 Dis) |
| API-A05 | `GET /admin/notifications?visit_id=&limit=`; kemudian `GET/PUT …/{channels \| schedules \| templates}` | Log penghantaran 24 jam terakhir atau satu lawatan (★); tetapan saluran, jadual dan templat (REQ-29) | Pilot |
| API-A06 | `GET/POST/PUT /admin/devices[/{id}]`, `POST /admin/devices/{id}/rotate-key` | Daftar peranti: senarai dengan bendera dalam talian, cipta (kunci ditunjukkan sekali), kemas kini label/stesen/titik servis/lokasi/IP/status, putar kunci (kunci lama terus terhenti); ADMIN | ★ |
| API-A07 | `GET /admin/integration/messages?type=&direction=&status=` | Log mesej (REQ-30) | Pilot |
| API-A08 | `POST /admin/integration/messages/{id}/retry` | Cuba semula mesej yang gagal | Pilot |
| API-A09 | `GET /admin/integration/health` | Sambungan, bilangan, saiz DLQ | ★ |
| API-A10 | `GET /admin/kpi/summary?date=&department=` | Jubin: daftar masuk, dalam hospital, selesai, % no-show, door-to-doctor, TAT farmasi, kepuasan, bahagian push/SMS (REQ-31) | ★ |
| API-A11 | `GET /admin/kpi/stations?date=` | Menunggu, median, P90, status bagi setiap stesen | Pilot |
| API-A12 | `GET /admin/kpi/heatmap?week=` | Daftar masuk per jam per hari dalam minggu | Pilot |
| API-A13 | `GET /admin/reports/{type}?from=&to=&department=&format=pdf \| xlsx` | Tujuh jenis laporan (REQ-32) | Pilot |
| API-A14 | `GET/POST/PUT/DELETE /admin/reports/schedules[/{id}]` | E-mel berjadual | Pilot |
| API-A15 | `GET /admin/audit?actor=&action=&from=&to=&limit=` | Jejak audit (REQ-24), terbaharu dahulu; `action` ialah awalan (cth. `queue.`), tetingkap lalai 7 hari, sehingga 500 baris; ADMIN atau MANAGEMENT | ★ |
| API-A16 | `GET /admin/config` (semua di bawah dalam satu bacaan), `GET /admin/issuing-locations`, `PUT /admin/issuing-locations/{code}`, `PUT /admin/facility` (lokasi lalai, skop tiket) | Lokasi pengeluaran (REQ-38) | ★ (dibina 8 Dis) |
| API-A17 | `GET /admin/ticket-series`, `PUT /admin/ticket-series/{code}` | Siri tiket: nama, teks kaunter, digit, FIFO atau berpemberat (REQ-38) | ★ (dibina 8 Dis) |
| API-A18 | `GET/POST /admin/ticket-series-rules`, `PUT/DELETE /admin/ticket-series-rules/{id}` | Peraturan siri: CATEGORY, DEPARTMENT, REDIRECT, DEFAULT ([02 §8.2](02-queue-algorithm.md)) | ★ (dibina 8 Dis) |
| API-A19 | `POST /admin/ticket-series/preview` | Siri manakah yang akan diterima pesakit (MRN) atau kategori dan jabatan | ★ (dibina 8 Dis) |
| API-A20 | `PUT /admin/stations/{stationId}` | Suis stesen `arrival_required` (REQ-43); ADMIN, diaudit | `{arrival_required}` → stesen | ★ |
| API-A21 | `GET /admin/issuing-locations/{code}/poster` | QR poster sesuatu lokasi (SCR-10): URL aplikasi pesakit `/daftar?lokasi=…&kod=…` dengan kod poster yang diterbitkan daripada rahsia pelayan (tiada lajur; menukar rahsia membatalkan semua poster) | → `{location_code, poster_code, url, qr_payload}` | ★ |

### 5.5 Integrasi

| Id | Kaedah & laluan | Tujuan | Skeleton |
|---|---|---|---|
| API-I01 | `GET /integration/health` | Liveness untuk adapter dan gateway | ★ |
| API-I02 | `GET /integration/push-subscriptions?visit_id=` | notification-worker membaca langganan sesuatu lawatan (endpoint, kunci, bahasa, URL penjejak; tiada identiti); `X-Integration-Key` | ★ |
| API-I03 | `POST /integration/notifications` | Worker melaporkan satu hasil penghantaran `{visit_id, kind, channel, status SENT \| FAILED \| GONE \| SUPPRESSED, subscription_id, detail}`; GONE membuang langganan, lima FAILED berturut-turut juga membuangnya | ★ |

Event HIS masuk dan keluar `qms-core` melalui topik RabbitMQ (MSG-nn dalam [05](05-his-integration.md)), bukan REST ([ADR-0004](../../adr/0004-his-events-via-rabbitmq-canonical-contract.md)).

## 6. Server-Sent Events

Semua strim: `Content-Type: text/event-stream`; setiap event mempunyai `id` = `seq` OutboxEvent (INV-11), `event` = jenis di bawah, `data` = JSON. Klien menyambung semula dengan `Last-Event-ID` dan menerima setiap event sejak itu; jurang yang lebih besar daripada tetingkap pengekalan (24 jam) menghasilkan satu snapshot EV-01 terlebih dahulu. Heartbeat setiap 15 s. Fallback polling (API-D05, API-D07, API-P03) memulangkan bentuk yang sama.

| Id | Event | Penerima | Payload |
|---|---|---|---|
| EV-01 | `queue.snapshot` | staf, TV | `{station_id, entries[{ticket, status, category, eligible}], now_calling[], updated_at}` |
| EV-02 | `queue.updated` | staf, TV | `{station_id, counts, order[ticket]}` |
| EV-03 | `entry.called` | staf, TV, pintu | `{entry_id?, ticket, station_id, service_point{id, label}, call_count, at}` (tiada `entry_id` kepada peranti) |
| EV-04 | `entry.recalled` | staf, TV, pintu | seperti EV-03 |
| EV-05 | `entry.serving` | staf, pintu | `{ticket, service_point, at}` |
| EV-06 | `entry.done` | staf, pintu | `{ticket, service_point, at}` |
| EV-07 | `entry.no_show` | staf, TV | `{ticket, station_id, at}` |
| EV-08 | `display.announce` | TV, edge | `{ticket, service_point_label, station_name{ms,en,zh,ta}, clip_ids[]}` |
| EV-09 | `tracker.position` | pesakit | `{station, ahead, estimate_min, now_calling, held: bool, journey[]}` |
| EV-10 | `tracker.called` | pesakit | `{ticket, service_point_label, station_name, directions_url?}` |
| EV-11 | `tracker.done` | pesakit | `{summary[{station, start, end}], total_min, next_appointment?, feedback_url}` |
| EV-12 | `station.status` | staf, TV | `{station_id, status, occupancy, virtual_hold: bool}` |
| EV-13 | `heartbeat` | semua | `{at}` |
| EV-14 | `entry.arrived` | staf | `{entry_id, ticket, station_id, arrived_at, at}` (REQ-43) |

## 7. Kod ralat

| HTTP | `code` | Bila |
|---|---|---|
| 400 | `VALIDATION` | Badan atau query tidak sah; `errors[]` menyenaraikan medan |
| 401 | `UNAUTHENTICATED` | Token, kunci atau JWT tiada atau tidak sah |
| 403 | `FORBIDDEN` | Peranan atau stesen tidak dibenarkan |
| 404 | `NOT_FOUND` | Id tidak dikenali, atau tiada temujanji hari ini (API-P01) |
| 409 | `ALREADY_CHECKED_IN`, `SERVICE_POINT_BUSY`, `MAX_CALLS_REACHED`, `STATE_CONFLICT` | Invarian atau mesin keadaan menolak peralihan |
| 410 | `TOKEN_EXPIRED` | Token pesakit melepasi `TOKEN_EXPIRY` atau Lawatan dalam keadaan terminal |
| 422 | `IDEMPOTENCY_MISMATCH`, `RULE_CYCLE` | Konflik semantik |
| 425 | `BEFORE_WINDOW` | Daftar masuk sebelum `CHECK_IN_WINDOW_MIN`; `opens_at` dalam badan |
| 429 | `RATE_LIMITED` | Dengan `Retry-After` |
| 503 | `STATION_CLOSED`, `DEPENDENCY_UNAVAILABLE` | Stesen tidak OPEN; outbox atau Redis tidak tersedia |

## 8. Payload representatif

```json
POST /api/v1/device/kiosk/check-in
{ "identify_ref": "idf_7f3…", "language": "ms", "print": true }

201 Created
{
  "visit_id": "7c1e…", "ticket": "A1024",
  "journey": [
    { "seq": 1, "station": { "id": "LAB-01", "name": "Makmal darah" }, "status": "ACTIVE", "hint": "Pergi sekarang" },
    { "seq": 2, "station": { "id": "CLN-ORT", "name": "Klinik Ortopedik" }, "status": "PLANNED", "appointment_at": "2026-12-08T10:00:00+08:00" },
    { "seq": 3, "station": { "id": "PHM-OP", "name": "Farmasi pesakit luar" }, "status": "PLANNED", "note": "Selepas jumpa doktor" }
  ],
  "tracker_url": "https://qms.example.gov.my/t/pt_9Kx…",
  "print_payload": { "ticket": "A1024", "qr": "https://qms.example.gov.my/t/pt_9Kx…", "issued_at": "2026-12-08T08:12:00+08:00" }
}
```

```json
POST /api/v1/staff/service-points/sp-ort-3/call-next
Idempotency-Key: 4b2d…

200 OK
{ "entry": { "entry_id": "e91…", "ticket": "P0024", "status": "CALLED", "call_count": 1,
             "patient": { "name": "AHMAD SABRI BIN YUSOF", "age": 68, "sex": "M", "mrn": "HSI10241" },
             "category": "ELDERLY", "service_point": { "id": "sp-ort-3", "label": "Room 3" }, "called_at": "2026-12-08T09:41:30+08:00" } }
```

```text
event: tracker.position
id: 184233
data: {"station":{"id":"CLN-ORT","name":"Klinik Ortopedik"},"ahead":0,"estimate_min":5,"now_calling":"P0024","held":false,"journey":[{"station":"LAB-01","status":"DONE"},{"station":"CLN-ORT","status":"ACTIVE"},{"station":"PHM-OP","status":"PLANNED"}]}
```

---
*Keperluan diliputi: REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-09, REQ-10, REQ-11, REQ-12, REQ-13, REQ-21, REQ-22, REQ-23, REQ-24 (pengesahan), REQ-25, REQ-26, REQ-28–REQ-32 (permukaan admin), REQ-35, REQ-36 (langganan).*
