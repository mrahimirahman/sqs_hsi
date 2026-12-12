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
| Bahasa | `Accept-Language` (`ms`, `en`) memilih rentetan paparan dalam respons; setiap medan `language` ialah `ms` atau `en` (REQ-14; Mandarin dan Tamil dikeluarkan daripada skop pada 11 Dis 2026) |
| Audit | Setiap perintah staf dan admin menulis AuditLog dalam transaksi yang sama (INV-10) |
| OpenAPI | Kontrak diterbitkan daripada `backend/qms-api/openapi.yaml`; fail ini ialah ringkasan untuk bacaan manusia dan mesti selari dengannya |

## 2. Model pengesahan

| Pemanggil | Kelayakan | Awalan laluan | Nota |
|---|---|---|---|
| Pesakit (PWA, pautan SMS, QR kiosk) | Token legap (opaque) `pt_…` sebagai `Authorization: Bearer` atau segmen laluan; skop VISIT atau APPOINTMENT; tamat tempoh `TOKEN_EXPIRY` | `/public/**` | Tiada akaun (REQ-13). Endpoint carian tanpa token dihadkan kadar mengikut IP dan fasiliti. |
| Peneman (REQ-57) | Token legap `pc_…` (skop COMPANION) dalam laluan, dicipta oleh pesakit melalui API-P19 | Laluan baca `/public/visits/{token}` | Baca sahaja: diterima oleh API-P03, API-P04 dan API-P07; 403 `COMPANION_READ_ONLY` pada API-P05, API-P06, API-P11, API-P17 dan API-P19; 404 `LINK_REVOKED` setelah dibatalkan; 410 `TOKEN_EXPIRED` selepas `TOKEN_EXPIRY`; token tidak dikenali 401 ([08 §3](08-security-pdpa.md)). |
| Peranti (kiosk, TV, pintu, edge) | `X-Device-Key` (per peranti, boleh diputar, disimpan dalam bentuk hash) + senarai benarkan IP fasiliti | `/device/**` | Peranti hanya melihat data stesennya sendiri. |
| Staf (skrin Vaadin 7, staff-web sementara) | JWT yang dikeluarkan oleh QMS selepas pengesahan tiket CAS 3.6 (API-S19); peranan COUNTER, CLINIC, PHARMACY, LAB (sejak 11 Dis 2026, REQ-61), ADMIN, MANAGEMENT; claim `station_ids` | `/staff/**`, `/admin/**` | Walking skeleton menggunakan log masuk dev API-S20 ([ADR-0009](../../adr/0009-cas-to-internal-jwt.md)). |
| Pelayan HIS (qms-client di dalam HIS) | Akaun servis client-credentials + senarai benarkan IP kepada pelayan HIS; identiti staf yang bertindak dibawa dalam `X-Acting-User` daripada sesi CAS dan ditulis ke log audit | `/staff/**` | REQ-35. |
| his-adapter, notification-worker | mTLS dalaman / client credentials | `/integration/**`, RabbitMQ | Tidak didedahkan melalui gateway awam. |

## 3. Endpoint awam (pesakit)

| Id | Kaedah & laluan | Tujuan | Permintaan → respons | Skeleton |
|---|---|---|---|---|
| API-P01 | `POST /public/appointments/lookup` | Daftar masuk sendiri melalui QR poster, langkah 1 (REQ-05, SCR-10): lokasi dan kod poster serta MRN atau IC yang ditaip pesakit | `{location_code, poster_code, mrn \| ic, language}` → `{lookup_token(APPOINTMENT, hari yang sama), patient{masked_name}, appointments_today[], eligible, opens_at, already_checked_in, tracker_token?, priority_category, series, redirect, declarable_categories[], location{code, name_ms, name_en, self_payment}}`; 403 kod poster salah; 404 tiada temujanji hari ini; 429 selepas 5 cubaan gagal per IP per jam | ★ |
| API-P02 | `POST /public/check-in` | Daftar masuk dengan token temujanji atau payload QR kiosk (REQ-03, REQ-05) | `{token \| qr_payload, presence, language}` → `201 {visit_id, ticket, tracker_token, journey[]}`; 409 sudah daftar masuk (memulangkan token tracker sedia ada); 425 sebelum tetingkap `{opens_at}` (EC-14) | ★ |
| API-P03 | `GET /public/visits/{token}` | Snapshot tracker (REQ-07); token VISIT atau COMPANION | → `{ticket, status, current{station, position, ahead, estimate_min, estimate_range{low, high}, estimate_source, estimate_confidence, now_calling, late}, journey[{station, status, times}], presence, notifications{push_subscribed}, role, lab?}`; `late` true apabila peraturan lewat tiba digunakan (REQ-51); `role` ∈ {`patient`, `companion`} (REQ-57): dengan token peneman blok pesakit membawa nama bertopeng sahaja dan `age`, `sex`, `mrn` bernilai null. Sejak 11 Dis 2026 (REQ-58, [02 §7](02-queue-algorithm.md)) anggaran ialah julat: `estimate_range` low–high dalam minit dibundarkan kepada 5, `estimate_source` ∈ {`live`, `history`, `blend`}, `estimate_confidence` ∈ {`high`, `medium`, `low`}; `estimate_min` dikekalkan dan sama dengan `low`. `lab` (REQ-61, [02 §12](02-queue-algorithm.md)) hadir apabila perjalanan mempunyai langkah LAB: `{stage PLANNED \| WAITING \| CALLED \| COLLECTED \| RESULT_READY, awaiting_result, fasting, service_point?, next_station?}`; tidak sekali-kali nama ujian atau keputusan | ★ |
| API-P04 | `GET /public/visits/{token}/stream` | Kemas kini langsung tracker; token VISIT atau COMPANION (REQ-57) | SSE: EV-09, EV-10, EV-11, EV-13 | ★ |
| API-P05 | `POST /public/visits/{token}/presence` | *Saya di sini* / *Tunggu di tempat lain* (REQ-08); tahanan virtual queue stesen dinilai semula ([02 §4](02-queue-algorithm.md)) | `{presence: PHYSICAL \| VIRTUAL}` → 200 `{visit_id, presence}` | ★ |
| API-P06 | `POST /public/visits/{token}/on-my-way` | Akui panggilan (REQ-09) | → 200; `on_my_way_at` pada baris staf | ★ |
| API-P07 | `GET /public/push/config`, `POST` / `DELETE /public/visits/{token}/push-subscription` | Web Push (REQ-36): kunci awam VAPID, kemudian daftar atau segarkan langganan pelayar (maksimum 5 bagi setiap lawatan), atau matikan | `{endpoint, keys{p256dh, auth}, language}` → 201 (baharu) / 200 (disegarkan) `{subscription_id}`; DELETE `{endpoint}` → 204. Juga menerima token COMPANION (REQ-57): langganan disimpan dengan `companion_token_id`, dikira dalam had 5 yang sama bagi setiap lawatan, membuka pautan peneman apabila ditekan, dan DELETE oleh peneman hanya membuang langganannya sendiri | ★ |
| API-P08 | `GET /public/appointments/{token}` | *Temujanji saya* (REQ-06) | → `[{date, items[{time, station, status}], confirmation, check_in_opens_at}]` | Pilot |
| API-P09 | `POST /public/appointments/{token}/confirm` | *Saya akan hadir* (REQ-02) | → 200 | Pilot |
| API-P10 | `POST /public/appointments/{token}/reschedule-request` | *Mohon tarikh baharu* (REQ-02) | `{reason?}` → 202; staf HIS bertindak dalam HIS | Pilot |
| API-P11 | `POST /public/visits/{token}/feedback` | Penilaian selepas lawatan (REQ-10) | `{score 1–5, comment?}` → 201; 409 `FEEDBACK_EXISTS` (satu bagi setiap lawatan) | ★ |
| API-P12 | `GET /public/tickets?facility&station&number` | *Cari nombor giliran saya* (REQ-11): posisi giliran sahaja | → `{ticket, station, status, ahead, estimate_min}`; tidak sekali-kali token atau nama | Pilot |
| API-P13 | `GET /public/payments/{intentId}`, `GET …/return` | Status bayaran untuk telefon (tiada data pesakit); pengembalian mendarat di penjejak sebaik nombor wujud | → `{intent_id, state, amount, exempt, receipt_no}`; return → 302 | ★ |
| API-P16 | `POST /public/tickets/recover` | Pulihkan pautan tracker yang hilang | `{facility, station, number, ic_last4 \| mrn}` → `{tracker_token}`; 5 cubaan per jam per IP ([08](08-security-pdpa.md)) | Pilot |
| API-P14 | `GET /public/facilities` | Direktori (REQ-12) | → `[{code, name, type, services[], hours, phone, map_url}]` | Kemudian |
| API-P15 | `POST /public/self-checkin` | Daftar masuk sendiri melalui QR poster, langkah 2 (REQ-05, REQ-41): daftar masuk, membayar di telefon jika lokasi mengutip fi ([13](13-self-payment.md)) | `{lookup_token, location_code, poster_code, language, declared_categories[]}` → 202 `{payment{intent_id, state, amount, pay_url, …}}` semasa pesakit membayar (telefon membuka `pay_url`; API-P13 `/return` mendarat di penjejak), 201 `{payment, visit_id, ticket, journey[], tracker_token, tracker_url, series}` jika dikecualikan atau lokasi tidak mengutip fi; 409 `COUNTER_REQUIRED` / `ALREADY_CHECKED_IN` / `REDIRECT`; 425 sebelum tetingkap | ★ |
| API-P17 | `POST` / `DELETE /public/visits/{token}/reminder-subscription` | "Ingatkan saya untuk temujanji akan datang" (REQ-54, [07 §8](07-notifications.md)): daftar langganan push pelayar ini terhadap **pesakit** lawatan itu, bukan lawatan, supaya peringatan sehari sebelum boleh sampai kepadanya sebelum lawatan seterusnya wujud (maksimum 5 bagi setiap pesakit, satu bagi setiap pesakit dan endpoint); atau matikan peringatan pada pelayar ini. Token VISIT | `{endpoint, keys{p256dh, auth}, language}` → 201 (baharu) / 200 (disegarkan) `{subscription_id, reminders: true, language}`; 409 `TOO_MANY_SUBSCRIPTIONS`; DELETE `{endpoint}` → 204 sama ada didaftarkan atau tidak. Tiada respons yang pernah mengandungi id pesakit, id lawatan atau MRN | ★ (dibina 11 Dis) |
| API-P18 | `GET` / `POST /public/location-check-in/{token}` | Daftar masuk melalui lokasi (REQ-56, [08 §4](08-security-pdpa.md)). `{token}` ialah token carian poster `pa_…` daripada API-P01 atau token penjejak bagi lawatan PLANNED hari ini. **GET** → `{enabled, eligible, opens_at, already_checked_in, radius_m, max_accuracy_m, self_payment}` (tidak pernah titik tengah fasiliti). **POST** menyemak mengikut susunan ini: had kadar (penghad API-P01 bagi setiap alamat, `LOOKUP_ATTEMPTS`; cubaan di luar geofence, token salah atau kod poster salah dikira, bacaan kurang tepat tidak); token dan kod poster; 409 `GEOFENCE_DISABLED` semasa suis fasiliti dimatikan; semakan API-P15 (409 `ALREADY_CHECKED_IN`, 404 `NOT_FOUND`, 425 `BEFORE_WINDOW`, 409 `COUNTER_REQUIRED`); 422 `LOW_ACCURACY` `{accuracy_m, max_accuracy_m}` apabila `accuracy_m` > `GEOFENCE_MAX_ACCURACY_M`; di dalam apabila jarak haversine ke titik tengah ≤ jejari + `accuracy_m`, jika tidak 403 `OUTSIDE_GEOFENCE` `{distance_m (dibundarkan kepada 10 m), radius_m}`. Setiap cubaan yang sampai ke semakan jarak menulis satu baris LocationCheck; koordinat tidak pernah disimpan atau dilog | `{latitude, longitude, accuracy_m, language, declared_categories[], location_code?, poster_code?}` → seperti API-P15: 201 `{visit_id, ticket, journey[], tracker_token, tracker_url, series, payment?}`, atau 202 `{payment{intent_id, state, amount, pay_url, …}}` semasa pesakit membayar | ★ (dibina 11 Dis) |
| API-P19 | `POST` / `GET /public/visits/{token}/companions`, `DELETE /public/visits/{token}/companions/{companionId}` | Pautan peneman (REQ-57, [08 §3](08-security-pdpa.md)); token VISIT sahaja. **Cipta** → 201 `{companion_id, share_url, created_at, expires_at, companion_max}` (URL kongsi dipulangkan sekali, hanya hash-nya disimpan); 409 `TOO_MANY_COMPANIONS` melebihi `COMPANION_MAX` pautan yang belum dibatalkan; 409 `VISIT_COMPLETED` setelah lawatan tamat. **Senarai** → `{companion_max, active, items[{companion_id, created_at, expires_at, revoked_at, active, push_subscribed}]}`, yang terawal dahulu, pautan yang dibatalkan dan tamat tempoh disenaraikan sebagai tidak aktif, tidak pernah URL. **Batal** → 204, idempoten; pautan itu kemudian menjawab 404 `LINK_REVOKED` dan langganan push-nya dipadam; 404 bagi pautan lawatan lain. Diaudit `companion.create` / `companion.revoke` dengan id lawatan dan id pautan | — → seperti diterangkan | ★ (dibina 11 Dis) |

## 4. Endpoint peranti

| Id | Kaedah & laluan | Tujuan | Permintaan → respons | Skeleton |
|---|---|---|---|---|
| API-D01 | `POST /device/kiosk/identify` | Baca MyKad, QR atau MRN yang ditaip (REQ-03) | `{mykad{ic, name} \| qr_payload \| mrn}` → `{patient{masked_name, mrn}, appointments_today[], eligible, opens_at?, priority_flags}` | ★ (mrn, qr) |
| API-D02 | `POST /device/kiosk/check-in` | Cipta Lawatan daripada kiosk | `{identify_ref, language, print: bool}` → `201 {visit_id, ticket, journey[], tracker_url, print_payload}`; 409 / 425 seperti API-P02 | ★ |
| API-D03 | `POST /device/kiosk/send-link` | *Hantar pautan ke telefon* | `{visit_id, phone?}` → 202 (SMS melalui notification-worker) | Pilot |
| API-D04 | `GET /device/displays/{deviceId}/stream` | Suapan langsung TV (REQ-25) | SSE: EV-01, EV-02, EV-03, EV-04, EV-07, EV-08, EV-12, EV-13 bagi stesen peranti tersebut | ★ |
| API-D05 | `GET /device/displays/{deviceId}/snapshot` | Fallback polling TV (5–10 s) | → `{now_calling[], recent[], stations[]}` | ★ |
| API-D06 | `GET /device/doors/{servicePointId}/stream` | Paparan pintu bilik (REQ-26) | SSE: EV-03, EV-04, EV-05, EV-06, EV-13, EV-15, EV-16 | ★ |
| API-D07 | `GET /device/doors/{servicePointId}/snapshot` | Fallback polling paparan pintu bilik | → `{current, next[3], service_point, paused, paused_at, pause_reason}`; `paused` true semasa bilik berehat (REQ-44, dibina 11 Dis 2026) | ★ |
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
| API-S01 | `GET /staff/stations/{stationId}/queue` | Giliran tersusun dengan kelayakan, label, perjalanan (REQ-21) | → `{station{…, expected_wait?}, counts{waiting, called, done, no_show, priority}, entries[{entry_id, ticket, patient{masked_name \| name, age, sex, mrn}, category, status, eligible, reason?, appointment_at, waiting_min, journey[], pharmacy_stage?, late, late_min?, requeue_count}]}`; `late` / `late_min` daripada peraturan lewat tiba (REQ-51), `requeue_count` daripada peraturan tidak hadir automatik (REQ-50). Sejak 11 Dis 2026 (REQ-58) `station.expected_wait` = `{ahead, estimate_min, range{low, high}, source, confidence, active_points}` bagi **entri layak yang terakhir** dalam susunan (tiada apabila susunan kosong); `active_points` mengira titik yang dibuka dan tidak berehat ([02 §7](02-queue-algorithm.md)) | ★ |
| API-S02 | `GET /staff/stations/{stationId}/stream` | Giliran langsung (Vaadin @Push atau staff-web) | SSE: EV-01..EV-07, EV-12, EV-13, EV-14, EV-15, EV-16, EV-17, EV-18; EV-19 di stesen LAB sahaja | ★ |
| API-S03 | `POST /staff/service-points/{spId}/call-next` | Panggil entri layak yang pertama ([02 §6](02-queue-algorithm.md)) | → `200 {entry}`; 204 tiada yang layak; 409 titik servis sibuk; 409 `SERVICE_POINT_PAUSED` semasa titik servis berehat (REQ-44) | ★ |
| API-S04 | `POST /staff/entries/{entryId}/recall` | Recall | → `{entry}`; 409 `MAX_CALLS` dicapai melainkan `override: true` (peranan) | ★ |
| API-S05 | `POST /staff/entries/{entryId}/skip` | Skip | → `{entry}` | ★ |
| API-S06 | `POST /staff/entries/{entryId}/no-show` | Tanda no-show | → `{entry}` | ★ |
| API-S07 | `POST /staff/entries/{entryId}/serve-start` | Mula melayan | → `{entry}` | ★ |
| API-S08 | `POST /staff/entries/{entryId}/serve-complete` | Selesai; perjalanan dimajukan ([03 §4](03-journey-rules.md)) | → `{entry, next_step?}` | ★ |
| API-S09 | `POST /staff/entries/{entryId}/transfer` | Pindah ke stesen lain (EC-08): entri menjadi TRANSFERRED, langkahnya SKIPPED, langkah STAFF di sasaran terus ACTIVE | `{target_station_id, keep_position: bool}` → `{new_entry}`; 409 `STATION_CLOSED` / `STATE_CONFLICT` | ★ |
| API-S10 | `POST /staff/visits/{visitId}/mark-urgent` | Arahan doktor: susunan U (REQ-18, EC-19) | `{reason}` → 200 `{visit_id, urgent}`; peranan CLINIC (403 jika tidak); diaudit | ★ |
| API-S21 | `POST /staff/visits/{visitId}/category` | Tukar kategori keutamaan lawatan, cth. kepada STANDARD apabila tiada kad ditunjukkan (EC-23); nombor dan siri kekal, entri WAITING menerima pemberat baharu | `{category, reason}` → `{visit_id, ticket, series, category}`; operator stesen entri aktif atau ADMIN | ★ (dibina 9 Dis) |
| API-S22 | `POST /staff/stations/{stationId}/arrivals` | Merekod ketibaan daripada QR tiket yang diimbas di kaunter, atau nombor tiket yang ditaip (REQ-43, [02 §10](02-queue-algorithm.md)); idempoten | `{qr_payload}` → `200 {entry, first_arrival, arrived_at, position{ahead, estimate_min}}`; 404 tidak dikenali; 409 `NOT_AT_STATION` / `NOT_CHECKED_IN` / `VISIT_COMPLETED`; 410 tamat tempoh | ★ |
| API-S23 | `POST /staff/service-points/{spId}/pause` | Bilik atau kaunter berehat, "Rehat" (REQ-44, [02 §6](02-queue-algorithm.md)); semakan kebenaran mengendali sama seperti API-S03; `Idempotency-Key`; idempoten (pause kali kedua mengekalkan masa pertama); diaudit `service_point.pause`; EV-15 | `{reason?}` (paling banyak 120 aksara) → `200 {service_point}` (ServicePointState: `id, label, station_id, status, paused, paused_at, paused_by, pause_reason`); 403 bukan pengendali; 409 `SERVICE_POINT_BUSY` selagi ada pesakit yang dipanggil atau sedang dilayan di situ (EC-35) | ★ (dibina 11 Dis) |
| API-S24 | `POST /staff/service-points/{spId}/resume` | Tamatkan rehat, "Sambung"; idempoten; diaudit `service_point.resume`; EV-16 | → `200 {service_point}`; 403 bukan pengendali | ★ (dibina 11 Dis) |
| API-S25 | `GET /staff/service-points/{spId}/next-preview` | Entri yang akan dipilih oleh call-next sekarang (REQ-45): pemilih yang sama seperti API-S03 (`QueueQueries.orderedEligibleFor`), tanpa kesan sampingan | → `200 {service_point, next: QueueEntryView \| null, at}`; 403 jika pengguna tidak boleh mengendali stesen itu | ★ (dibina 11 Dis) |
| API-S26 | `GET /staff/stations/{stationId}/capacity-alerts` | Amaran kapasiti aktif stesen untuk sepanduk panel panggilan (REQ-52, [02 §11](02-queue-algorithm.md)); perubahan langsung tiba sebagai EV-17 / EV-18 pada API-S02 | → `200 [{alert_id, station{id, name_ms, name_en}, kind WAIT \| QUEUE_LENGTH, value, peak_value, threshold, raised_at, active}]` (kosong jika tiada); 403 jika pengguna tidak boleh mengendalikan stesen itu | ★ (dibina 11 Dis) |
| API-S27 | `GET /staff/lab/stations/{stationId}/board` | Papan konsol makmal (REQ-61, [02 §12](02-queue-algorithm.md)): entri langsung stesen yang dikumpulkan, serta pesanan hari ini yang telah diambil sebagai kad; `Accept-Language` memilih nama stesen. Panggilan, panggil semula, langkau dan tidak hadir di kaunter pengambilan ialah API-S03..S06 pada titik servis stesen itu sendiri; perubahan langsung tiba sebagai EV-02 dan EV-19 pada API-S02 | → `200 {station (seperti API-S01, dengan expected_wait), counts{waiting, called, collected, result_ready}, waiting[], called[], missed[] (setiap satu `{entry: QueueEntryView, lab}`), collected[], result_ready[] (setiap satu `{visit_id, ticket, patient, lab}`, satu kad bagi setiap pesakit, terbaharu dahulu), fasting_priority_until, updated_at}`; `lab` = `{tests[] (nama), fasting, priority ROUTINE \| URGENT, wait_for_result, placement, collected_at, result_ready_at, fasting_priority}`; 404 apabila stesen bukan jenis LAB; 403 jika pengguna tidak boleh mengendali stesen itu | ★ (dibina 11 Dis) |
| API-S28 | `POST /staff/lab/entries/{entryId}/collected` | "Sampel diambil" (REQ-61): merekodkan pengambilan pada pesanan makmal terbuka pesakit di stesen itu dan menyelesaikan entri makmal (serve-start dahulu jika baru dipanggil), maka perjalanan maju atau menahan klinik menunggu keputusan ([03 §4](03-journey-rules.md)); `Idempotency-Key`; diaudit `lab.collected`; EV-19 (COLLECTED) | → `200 {entry, lab, next_step?}` (`next_step` = langkah yang kini ACTIVE, jika ada); 409 `STATE_CONFLICT` melainkan entri CALLED atau SERVING; 404 bagi entri di luar stesen LAB; 403 jika pengguna tidak boleh mengendali stesen itu | ★ (dibina 11 Dis) |
| API-S17 | `POST /staff/pharmacy/entries/{entryId}/stage` | Saringan → Penyediaan → Sedia (REQ-23) | `{stage}` → `{entry}`; READY menjadikan entri layak | ★ |

Kaunter farmasi memanggil API-S03 pada titik servis masing-masing; hanya entri READY yang layak. Kaunter makmal berbuat demikian juga; pemberat berpuasa [02 §12](02-queue-algorithm.md) digunakan di sisi pelayan.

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
| API-A13 | `GET /admin/reports/{type}?from=&to=&department=&format=pdf \| xlsx` | Tujuh jenis laporan (REQ-32). **Jenis `satisfaction` dibina** (REQ-53, SCR-17): `GET /admin/reports/satisfaction?from=&to=&format=json \| csv`, tarikh `YYYY-MM-DD`, lalai 7 hari terakhir termasuk hari ini, paling lama 366 hari; bagi setiap stesen bagi setiap hari `count`, `average`, `distribution` 1–5 dan `response_rate` = penilaian ÷ lawatan COMPLETED yang dilayan di stesen itu pada hari itu (satu penilaian dikira bagi setiap stesen tempat lawatan dilayan), serta jumlah fasiliti dan trend harian yang mengira setiap lawatan sekali; `csv` ialah muat turun (`laporan-kepuasan-{from}-{to}.csv`, UTF-8 dengan BOM, sel teks yang bermula dengan `=`, `+`, `-` atau `@` diberi awalan apostrofi untuk mengelakkan suntikan formula); 400 julat atau format tidak sah; ADMIN atau MANAGEMENT | Pilot; satisfaction ★ (dibina 11 Dis) |
| API-A14 | `GET/POST/PUT/DELETE /admin/reports/schedules[/{id}]` | E-mel berjadual | Pilot |
| API-A15 | `GET /admin/audit?actor=&action=&from=&to=&limit=` | Jejak audit (REQ-24), terbaharu dahulu; `action` ialah awalan (cth. `queue.`), tetingkap lalai 7 hari, sehingga 500 baris; ADMIN atau MANAGEMENT | ★ |
| API-A16 | `GET /admin/config` (semua di bawah dalam satu bacaan), `GET /admin/issuing-locations`, `PUT /admin/issuing-locations/{code}`, `PUT /admin/facility` (lokasi lalai, skop tiket) | Lokasi pengeluaran (REQ-38) | ★ (dibina 8 Dis) |
| API-A17 | `GET /admin/ticket-series`, `PUT /admin/ticket-series/{code}` | Siri tiket: nama, teks kaunter, digit, FIFO atau berpemberat (REQ-38) | ★ (dibina 8 Dis) |
| API-A18 | `GET/POST /admin/ticket-series-rules`, `PUT/DELETE /admin/ticket-series-rules/{id}` | Peraturan siri: CATEGORY, DEPARTMENT, REDIRECT, DEFAULT ([02 §8.2](02-queue-algorithm.md)) | ★ (dibina 8 Dis) |
| API-A19 | `POST /admin/ticket-series/preview` | Siri manakah yang akan diterima pesakit (MRN) atau kategori dan jabatan | ★ (dibina 8 Dis) |
| API-A20 | `PUT /admin/stations/{stationId}` | Suis stesen `arrival_required` (REQ-43), `waiting_capacity`, dan peraturan giliran (REQ-50, REQ-51, [02 §6.1, §6.2](02-queue-algorithm.md)); ADMIN, diaudit. Medan yang tidak dihantar kekal tidak berubah; `auto_no_show_after_calls` 1–10 atau 0 = kembali kepada `MAX_CALLS`; `late_arrival_min` 1–480 atau 0 = peraturan mati | `{arrival_required?, waiting_capacity?, auto_no_show_enabled?, auto_no_show_after_calls?, auto_requeue_once?, late_arrival_min?}` → paparan stesen, yang juga membawa medan peraturan giliran serta `max_calls`, `call_timeout_min` baca sahaja; 400 di luar julat | ★ (peraturan giliran dibina 11 Dis) |
| API-A21 | `GET /admin/issuing-locations/{code}/poster` | QR poster sesuatu lokasi (SCR-10): URL aplikasi pesakit `/daftar?lokasi=…&kod=…` dengan kod poster yang diterbitkan daripada rahsia pelayan (tiada lajur; menukar rahsia membatalkan semua poster) | → `{location_code, poster_code, url, qr_payload}` | ★ |

| API-A22 | `GET /admin/capacity-alerts?from=&to=`, `GET /admin/capacity-alerts/thresholds`, `PUT /admin/capacity-alerts/thresholds/{stationId}` | Amaran kapasiti stesen (REQ-52, [02 §11](02-queue-algorithm.md)): amaran aktif dan sejarah yang dinaikkan dalam [`from`, `to`) (instan ISO, lalai 7 hari terakhir, terbaharu dahulu, sehingga 500) sebagai `{active[], history[], from, to}`; had bagi setiap stesen bersama masa menunggu paling lama dan bilangan menunggu semasa; tetapkan `{wait_alert_minutes, queue_length_alert}` (1–1440 dan 1–10000; 0 atau null = mati), diaudit `config.station.capacity_alert`, dinilai semula serta-merta. Bacaan ADMIN atau MANAGEMENT; PUT ADMIN | ★ (dibina 11 Dis) |
| API-A23 | `POST /admin/reminders/run?date=&ignore_quiet_hours=`, `GET /admin/reminders?date=` | Peringatan temujanji sehari sebelum (REQ-54, [07 §8](07-notifications.md)). **Jalankan** tugas bagi `date` (lalai esok) sekarang: ADMIN sahaja, diaudit `notification.reminders.run`; → `{service_date, patients, sent, already_sent, not_planned, reminder_ids[]}`; 400 `VALIDATION` bagi tarikh lepas; 409 `REMINDERS_DISABLED` semasa suis fasiliti dimatikan; 409 `QUIET_HOURS` dalam `QUIET_HOURS` kecuali `ignore_quiet_hours=true`. **Senaraikan** apa yang dihantar bagi `date` (lalai esok), ADMIN atau MANAGEMENT: `[{id, service_date, appointment_time, appointment_count, station{id, name_ms, name_en}, location_code, link_kind, subscriptions, triggered_by, created_at, outcomes[{channel, status, detail, at}]}]`; tiada nama, MRN atau id pesakit | ★ (dibina 11 Dis) |
| API-A24 | `GET` / `PUT /admin/facility/geofence` | Daftar masuk melalui lokasi (REQ-56): titik tengah, jejari dan suis fasiliti. Baca ADMIN atau MANAGEMENT → `{facility, enabled, latitude, longitude, radius_m, default_radius_m, max_accuracy_m, min_radius_m, max_radius_m}`; PUT ADMIN `{enabled?, latitude?, longitude?, radius_m?}` (medan yang tidak diberi kekal) → paparan yang sama; 400 `VALIDATION` bagi latitud di luar −90..90, longitud di luar −180..180, jejari di luar 50–2000 m, atau menghidupkan tanpa titik tengah; diaudit `config.facility.geofence` | ★ (dibina 11 Dis) |
| API-A25 | `GET /admin/wait-profile?station=&dow=` | Profil masa menunggu sejarah (REQ-58, [02 §7.1](02-queue-algorithm.md)): baris StationWaitProfile, semua stesen dan hari apabila penapis tiada; ADMIN atau MANAGEMENT | → `200 {window_from, window_to, built_at, history_weeks, rows[{station_id, dow, hour, samples, days, service_median_min, service_p80_min, wait_samples, wait_median_min, wait_p80_min, throughput_per_hour, open_points}]}` (`window_*` dan `built_at` null sebelum binaan pertama); 400 `VALIDATION` bagi `dow` di luar 1..7 | ★ (dibina 11 Dis) |
| API-A26 | `POST /admin/wait-profile/rebuild` | Bina semula profil masa menunggu sekarang daripada `PREDICTION_HISTORY_WEEKS` minggu sebelum hari ini (tugas malam melakukan perkara yang sama); menggantikan setiap baris dan memuat semula cache ramalan; ADMIN sahaja, diaudit `queue.wait_profile.rebuild` dengan bilangan baris dan stesen | → `200 {window_from, window_to, history_weeks, stations, rows, built_at}`; 403 bagi peranan lain | ★ (dibina 11 Dis) |

### 5.5 Integrasi

| Id | Kaedah & laluan | Tujuan | Skeleton |
|---|---|---|---|
| API-I01 | `GET /integration/health` | Liveness untuk adapter dan gateway | ★ |
| API-I02 | `GET /integration/push-subscriptions?visit_id=` | notification-worker membaca langganan sesuatu lawatan (endpoint, kunci, bahasa, URL penjejak; tiada identiti); `X-Integration-Key`. Sejak 11 Dis 2026 setiap baris membawa `companion: boolean` (didaftarkan melalui pautan peneman, REQ-57), supaya worker dapat menyusun kata VISIT_DONE bagi peneman tanpa ajakan penilaian ([07 §7](07-notifications.md)) | ★ |
| API-I03 | `POST /integration/notifications` | Worker melaporkan satu hasil penghantaran `{visit_id \| reminder_id, kind, channel, status SENT \| FAILED \| GONE \| SUPPRESSED, subscription_id, detail}`; GONE membuang langganan, lima FAILED berturut-turut juga membuangnya. Sejak 11 Dis 2026 peringatan temujanji melaporkan `reminder_id` dan bukan `visit_id` (REQ-54); langganan itu ialah langganan peringkat pesakit (API-P17), dan SENT mengemas kini `last_used_at` langganan itu | ★ |
| API-I04 | `GET /integration/reminder-subscriptions?reminder_id=` | notification-worker membaca langganan peringkat pesakit yang menjadi sasaran peringatan temujanji (REQ-54): `[{id, endpoint, p256dh, auth, language}]`, tanpa id pesakit; `X-Integration-Key`; 404 peringatan tidak dikenali | ★ (dibina 11 Dis) |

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
| EV-08 | `display.announce` | TV, edge | `{ticket, service_point_label, station_name{ms,en}, clip_ids[]}`; pengumum TV (REQ-55, [07 §9](07-notifications.md)) membina ayat daripada `ticket` dan `service_point_label` dan belum menggunakan `clip_ids` |
| EV-09 | `tracker.position` | pesakit | `{station, ahead, estimate_min, estimate_range{low, high}, estimate_source, estimate_confidence, now_calling, held: bool, late: bool, journey[], entry_status?, lab_stage?}`; medan anggaran seperti API-P03 (REQ-58); `lab_stage` COLLECTED atau RESULT_READY dengan `entry_status` DONE apabila langkah makmal selesai dan belum ada yang langsung, supaya tracker memuat semula snapshotnya (REQ-61) |
| EV-10 | `tracker.called` | pesakit | `{ticket, service_point_label, station_name, directions_url?}` |
| EV-11 | `tracker.done` | pesakit | `{summary[{station, start, end}], total_min, next_appointment?, feedback_url}` |
| EV-12 | `station.status` | staf, TV | `{station_id, status, occupancy, virtual_hold: bool}` |
| EV-13 | `heartbeat` | semua | `{at}` |
| EV-14 | `entry.arrived` | staf | `{entry_id, ticket, station_id, arrived_at, at}` (REQ-43) |
| EV-15 | `service_point.paused` | staf, pintu | `{station_id, service_point{id, label}, paused, paused_at, reason, at}`; tiada ID staf (REQ-44, API-S23) |
| EV-16 | `service_point.resumed` | staf, pintu | seperti EV-15, dengan `paused` false (API-S24) |
| EV-17 | `station.alert_raised` | staf | `{alert_id, station_id, station_name{ms,en}, kind WAIT \| QUEUE_LENGTH, value, threshold, active: true, raised_at, at}` (REQ-52, [02 §11](02-queue-algorithm.md)) |
| EV-18 | `station.alert_cleared` | staf | seperti EV-17, dengan `active` false dan `cleared_at` |
| EV-19 | `lab.stage_changed` | staf (stesen LAB) | `{station_id, ticket?, stage COLLECTED \| RESULT_READY, at}`; sampel telah diambil (API-S28 atau apa-apa penyelesaian entri makmal) atau MSG-09 tiba (REQ-61, [02 §12](02-queue-algorithm.md)); tiada data pesakit |

Peraturan tidak hadir automatik ([02 §6.1](02-queue-algorithm.md)) menggunakan semula event sedia ada: ulang giliran menghantar `entry.skipped` (dengan `requeued` true) dan EV-02 ke strim staf stesen; pelepasan menghantar EV-07.

## 7. Kod ralat

| HTTP | `code` | Bila |
|---|---|---|
| 400 | `VALIDATION` | Badan atau query tidak sah; `errors[]` menyenaraikan medan |
| 401 | `UNAUTHENTICATED` | Token, kunci atau JWT tiada atau tidak sah |
| 403 | `FORBIDDEN` | Peranan atau stesen tidak dibenarkan; pautan peneman diimbas di kaunter (API-S22) |
| 403 | `COMPANION_READ_ONLY` | Token peneman pada endpoint yang bertindak bagi pihak pesakit (REQ-57) |
| 403 | `OUTSIDE_GEOFENCE` | Lokasi API-P18 di luar geofence; `distance_m`, `radius_m` dalam badan |
| 404 | `NOT_FOUND` | Id tidak dikenali, atau tiada temujanji hari ini (API-P01) |
| 404 | `LINK_REVOKED` | Pautan peneman dibatalkan oleh pesakit (API-P19) |
| 409 | `ALREADY_CHECKED_IN`, `SERVICE_POINT_BUSY`, `SERVICE_POINT_PAUSED`, `MAX_CALLS_REACHED`, `STATE_CONFLICT`, `TOO_MANY_SUBSCRIPTIONS` (API-P07, API-P17), `REMINDERS_DISABLED`, `QUIET_HOURS` (API-A23), `GEOFENCE_DISABLED` (API-P18), `TOO_MANY_COMPANIONS`, `VISIT_COMPLETED` (API-P19) | Invarian atau mesin keadaan menolak peralihan |
| 410 | `TOKEN_EXPIRED` | Token pesakit melepasi `TOKEN_EXPIRY` atau Lawatan dalam keadaan terminal |
| 422 | `IDEMPOTENCY_MISMATCH`, `RULE_CYCLE`, `LOW_ACCURACY` (API-P18, `accuracy_m` dan `max_accuracy_m` dalam badan) | Konflik semantik |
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
data: {"station":{"id":"CLN-ORT","name":"Klinik Ortopedik"},"ahead":0,"estimate_min":5,"estimate_range":{"low":5,"high":10},"estimate_source":"blend","estimate_confidence":"medium","now_calling":"P0024","held":false,"late":false,"journey":[{"station":"LAB-01","status":"DONE"},{"station":"CLN-ORT","status":"ACTIVE"},{"station":"PHM-OP","status":"PLANNED"}]}
```

---
*Keperluan diliputi: REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-09, REQ-10, REQ-11, REQ-12, REQ-13, REQ-21, REQ-22, REQ-23, REQ-24 (pengesahan), REQ-25, REQ-26, REQ-28–REQ-32 (permukaan admin), REQ-35, REQ-36 (langganan), REQ-44, REQ-45 (rehat dan pratonton), REQ-50, REQ-51 (medan peraturan giliran), REQ-52 (amaran kapasiti), REQ-53 (laporan kepuasan), REQ-54 (langganan dan tugas peringatan), REQ-55 (EV-08 bagi pengumum), REQ-56 (API-P18, API-A24), REQ-57 (API-P19, token peneman pada API-P03, API-P04, API-P07; `companion` pada API-I02), REQ-58 (julat anggaran pada API-P03, EV-09, API-S01; API-A25, API-A26), REQ-61 (API-S27, API-S28, EV-19, `lab` pada API-P03).*
