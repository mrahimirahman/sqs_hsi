# 01 · Model Domain

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** entiti, atribut, hubungan, mesin keadaan dan invarian. Fail lain merujuk nama yang ditakrifkan di sini. Peraturan susunan terdapat dalam [02-queue-algorithm.md](02-queue-algorithm.md); peraturan perjalanan dalam [03-journey-rules.md](03-journey-rules.md).

## 1. Gambaran keseluruhan entiti

```mermaid
erDiagram
  Facility ||--o{ Station : mempunyai
  Station ||--o{ ServicePoint : mempunyai
  Station ||--o{ StationAlert : menaikkan
  Station ||--o{ StationWaitProfile : mengagregat
  Patient ||--o{ Appointment : mempunyai
  Patient ||--o{ HisOrder : mempunyai
  HisOrder |o--o| LabOrder : diperincikan_oleh
  LabOrder ||--o{ LabOrderTest : menyenaraikan
  Patient ||--o{ Visit : mempunyai
  Facility ||--o{ Visit : menempatkan
  Visit ||--|{ JourneyStep : terdiri_daripada
  Appointment |o--o| JourneyStep : dipenuhi_oleh
  JourneyStep |o--o| QueueEntry : beratur_sebagai
  Station ||--o{ QueueEntry : membaris
  ServicePoint |o--o{ QueueEntry : melayani
  QueueEntry ||--o{ CallEvent : merekod
  Visit ||--o{ PatientToken : diakses_melalui
  Visit ||--o{ Notification : mencetuskan
  Visit ||--o{ PushSubscription : melanggan
  PatientToken |o--o{ PushSubscription : milik_peneman
  Facility ||--o{ LocationCheck : merekod
  Visit |o--o{ LocationCheck : disahkan_oleh
  Patient ||--o{ PatientPushSubscription : melanggan
  Patient ||--o{ ReminderSent : diingatkan
  ReminderSent ||--o{ Notification : merekod
  Facility ||--o{ TicketSequence : menomborkan
  Facility ||--o{ IssuingLocation : mempunyai
  IssuingLocation ||--o{ TicketSeries : mengeluarkan
  TicketSeries ||--o{ TicketSeriesRule : memilih
  Facility ||--o{ SequencingRule : mengkonfigurasi
  Facility ||--o{ PriorityCategory : mengkonfigurasi
  Facility ||--o{ Device : mendaftarkan
```

## 2. Entiti

Jenis atribut adalah indikatif. `enc` = disulitkan dalam storan (at rest) dan dipaparkan kepada staf sahaja; `hash` = hash sehala, nilai mentah tidak sekali-kali disimpan.

### 2.1 Konfigurasi

| Entiti | Atribut utama | Nota |
|---|---|---|
| **Facility** | `code` (cth. HSI), `name_en`, `name_bm`, `timezone` (Asia/Kuala_Lumpur), `geofence_lat`, `geofence_lng` (titik tengah), `geofence_radius_m` (lalai `GEOFENCE_RADIUS_M`), `geofence_enabled` (bool, lalai false; migrasi V13), `ticket_scope` (FACILITY), `reminders_enabled` (bool, lalai true; migrasi V12) | Satu bagi setiap hospital atau klinik kesihatan (REQ-12). `reminders_enabled` menghidupkan atau mematikan tugas peringatan sehari sebelum (REQ-54, [07 §8](07-notifications.md)). `geofence_enabled` menghidupkan atau mematikan daftar masuk melalui lokasi (REQ-56, API-A24); ia hanya boleh dihidupkan apabila titik tengah ditetapkan. Titik tengah HSI diseed sebagai 1.5338, 103.7928 oleh V13 (anggaran, diambil daripada peta; V2 telah menyeed 1.5083, 103.7986), untuk disahkan oleh HSI sebelum suis dihidupkan (OQ-30). |
| **Station** | `facility`, `his_code`, `type` ∈ {LAB, CLINIC, BILLING, PHARMACY, REGISTRATION}, `name_en`, `name_bm`, `department`, `operating_hours[]`, `waiting_capacity`, `status` ∈ {OPEN, PAUSED, CLOSED}, `check_in_window_min` (lalai `CHECK_IN_WINDOW_MIN`), `default_service_min`, `poster_qr_secret`, `arrival_required` (bool, lalai false: panggil hanya pesakit yang diimbas tiba di kaunter, REQ-43); peraturan giliran (migrasi V10): `auto_no_show_enabled` (bool, lalai false), `auto_no_show_after_calls` (1–10, tiada = `MAX_CALLS`), `auto_requeue_once` (bool, lalai true), `late_arrival_min` (1–480, tiada = mati; `LATE_ARRIVAL_MIN` stesen); amaran kapasiti (migrasi V11): `wait_alert_minutes`, `queue_length_alert` (tiada = mati) | REQ-28; peraturan giliran REQ-50, REQ-51 ([02 §6.1, §6.2](02-queue-algorithm.md)); amaran REQ-52 ([02 §11](02-queue-algorithm.md)). `his_code` memetakan kod temujanji/pesanan HIS kepada stesen ([05](05-his-integration.md)). |
| **ServicePoint** | `station`, `label` ("Bilik 3", "Kaunter 2"), `kind` ∈ {ROOM, COUNTER}, `status` ∈ {OPEN, CLOSED}, `current_staff_id`, `current_entry`, `series[]` (kosong = mana-mana), `paused_at`, `paused_by`, `pause_reason` (rehat, "Rehat"; migrasi V9) | Seorang pesakit pada satu masa. Kaunter yang mempunyai siri hanya memanggil siri tersebut ([02 §8.4](02-queue-algorithm.md)). Rehat berasingan daripada `status` dan daripada PAUSED stesen: titik servis kekal OPEN, tetapi selagi `paused_at` ditetapkan call-next di situ ditolak, dan titik servis yang mempunyai entri CALLED atau SERVING tidak boleh berehat (REQ-44, [02 §6](02-queue-algorithm.md)). |
| **SequencingRule** | `facility`, `type` ∈ {DEPENDENCY, LAST, CONDITIONAL, LOAD_BALANCE, VIRTUAL_QUEUE}, `config` (JSON mengikut jenis, lihat [03](03-journey-rules.md)), `priority` (tertib penilaian), `active`, `note` | REQ-15. |
| **PriorityCategory** | `facility`, `code` ∈ {STANDARD, ELDERLY, OKU, PENSIONER, BLOOD_DONOR, PREGNANT, URGENT}, `weight`, `source` ∈ {DEFAULT, HIS_AGE, HIS_FLAG, HIS_ENTITLEMENT, COUNTER_CARD, CLINICAL}, `min_age` (ELDERLY: 60), `citizen_only` (ELDERLY: true), `active` | REQ-18. Pemberat menyusun giliran klinik dan farmasi; siri di pendaftaran dipilih oleh TicketSeriesRule ([02 §8.5](02-queue-algorithm.md)). Pemberat lalai `WEIGHT_STANDARD`, `WEIGHT_PRIORITY`. |
| **IssuingLocation** | `facility`, `code` (cth. REG-MAIN), `name_bm`, `name_en`, `own_numbering` (bool), peranti (kiosk, TV) | Tempat yang mengeluarkan nombor (REQ-38, [02 §8.1](02-queue-algorithm.md)). |
| **TicketSeries** | `location`, `code` (satu huruf, unik bagi setiap fasiliti), `name_bm`, `name_en`, `digits` (4), `ordering` ∈ {WEIGHTED, FIFO}, `active` | Dilayan oleh titik servis yang menyenaraikannya ([ADR-0018](../../adr/0018-ticket-series-per-issuing-location.md)). |
| **TicketSeriesRule** | `series`, `kind` ∈ {CATEGORY, DEPARTMENT, REDIRECT, DEFAULT}, `values[]` (kod kategori atau kod jabatan HIS), `rank`, `message_bm`, `message_en` (REDIRECT) | Dinilai mengikut susunan rank semasa pengeluaran; padanan pertama menang ([02 §8.2](02-queue-algorithm.md)). |
| **Device** | `facility`, `kind` ∈ {KIOSK, TV, DOOR, EDGE}, `label`, `stations[]` atau `service_point`, `api_key_hash`, `allowed_ip`, `last_seen_at`, `status` | REQ-25–27; kunci bagi setiap peranti ([08](08-security-pdpa.md)). |
| **MessageTemplate**, **NotificationSchedule**, **Channel** | lihat [07-notifications.md](07-notifications.md) | REQ-29. |

### 2.2 Pesakit dan temujanji (daripada HIS)

| Entiti | Atribut utama | Nota |
|---|---|---|
| **Patient** | `mrn` (unik bagi setiap fasiliti), `ic_hash`, `name_enc`, `dob`, `sex`, `phone_enc`, `priority_flags` ⊆ {ELDERLY, OKU, PENSIONER, BLOOD_DONOR, PREGNANT}, `source_message_id`, `updated_at` | Daripada baris `persons` / `patients` HIS melalui MSG-01. `ELDERLY` diterbitkan semasa daftar masuk daripada `dob` (60+), kewarganegaraan (`nation_code` MYS) dan bukan pesara, sama seperti peraturan HIS `CheckWargaEmas`; `OKU` daripada bendera `person_is_oku` HIS; `PENSIONER` daripada `occupation_code` HIS (kod pesara); `BLOOD_DONOR` diisytiharkan di kiosk dan disahkan di kaunter; `PREGNANT` daripada bendera kehamilan pada pesanan yang aktif atau ditetapkan di kaunter (REQ-18, OQ-08). IC mentah tidak sekali-kali disimpan (REQ-37). |
| **Appointment** | `his_appt_id` (unik), `patient`, `station` (melalui `his_code`), `scheduled_at`, `status` (§3.3), `confirmation` ∈ {NONE, CONFIRMED, RESCHEDULE_REQUESTED}, `superseded_by`, `source_message_id` | Daripada SIU. Banyak temujanji pada satu hari menjadi satu Lawatan. |
| **HisOrder** | `his_order_id`, `patient`, `kind` ∈ {LAB, PRESCRIPTION, CHARGE}, `station`, `items_count`, `status`, `service_date`, `source_message_id` | Daripada suapan ORM / RDE / caj. Memacu langkah perjalanan (REQ-16, REQ-17, REQ-61). |
| **LabOrder** | `id` yang sama dengan HisOrder-nya (kind LAB; migrasi V16), `fasting` (bool), `pre_clinic` (bool atau tidak dinyatakan: true = dipesan lebih awal, makmal sebelum klinik; false = selepas), `wait_for_result` (bool, lalai = `pre_clinic`: klinik menunggu MSG-09), `priority` ∈ {ROUTINE, URGENT}, `his_appt_id`, `placement` ∈ {BEFORE_CLINIC, AFTER_CLINIC} (diputuskan sekali oleh journey engine, [03 §3.1](03-journey-rules.md)), `collected_at`, `collected_by`, `result_ready_at` | Apa yang diperlukan oleh giliran makmal di atas pesanan itu (REQ-61, MSG-04, MSG-09). Tidak membawa nilai keputusan. `collected_at` ditetapkan oleh "Sampel diambil" atau oleh apa sahaja yang menyelesaikan entri makmal ([02 §12](02-queue-algorithm.md)); `result_ready_at` oleh MSG-09. |
| **LabOrderTest** | `lab_order`, `seq`, `code`, `name` | Ujian sesuatu pesanan dalam susunan HIS (cth. FBC "Full blood count"): kod dan nama paparan sahaja, tidak sekali-kali nilai atau keputusan; dipaparkan kepada staf makmal, tidak sekali-kali kepada pesakit (REQ-61). |

### 2.3 Lawatan dan giliran (dimiliki oleh QMS)

| Entiti | Atribut utama | Nota |
|---|---|---|
| **Visit** | `id` (ID Lawatan, dipaparkan sebagai nombor giliran pertama), `patient`, `facility`, `service_date`, `status` (§3.1), `check_in_channel` ∈ {KIOSK, COUNTER, SELF_QR}, `priority_category`, `urgent` (bool), `companion_phone_enc`, `opened_at`, `closed_at`, `feedback_score` | REQ-01. Tepat satu Lawatan bukan terminal bagi setiap `(patient, facility, service_date)`. |
| **JourneyStep** | `visit`, `station`, `seq`, `origin` ∈ {APPOINTMENT, RULE, HIS_ORDER, STAFF}, `appointment`, `his_order`, `status` ∈ {PLANNED, READY, ACTIVE, DONE, SKIPPED, CANCELLED}, `depends_on[]` (id langkah), `allow_early_by` (id staf) | Satu bagi setiap stesen setiap lawatan. `READY` = kebergantungan dipenuhi dan stesen dibuka; `ACTIVE` = pesakit sedang beratur atau sedang dilayani di stesen tersebut. |
| **QueueEntry** | `visit`, `step`, `station`, `ticket_number` (cth. A1024), `series`, `weight`, `presence` ∈ {PHYSICAL, VIRTUAL}, `status` (§3.2), `joined_at`, `call_count`, `last_called_at`, `service_point`, `pharmacy_stage` ∈ {SCREENING, PREPARATION, READY, DISPENSED} (PHARMACY sahaja), `held` (bool), `arrived_at` (kali pertama dilihat di stesen: imbasan kaunter, atau tersirat apabila dilayan, REQ-43), `requeue_count` (berapa kali diletakkan semula oleh peraturan tidak hadir automatik, lalai 0, REQ-50), `late_min` (minit lewat berbanding temujanji langkah itu, tiada = tepat masa, REQ-51), `predicted_wait_min` (anggaran yang dipaparkan semasa entri menyertai, untuk metrik ketepatan; migrasi V15, REQ-58), `served_start`, `served_end`, `transferred_to` | Baris giliran itu sendiri. Satu bagi setiap JourneyStep. `late` dalam paparan = `late_min` ditetapkan. |
| **TicketSequence** | `facility`, `service_date`, `series`, `last_no` | Pengagihan dengan kunci baris (row lock) (REQ-19, [02 §8](02-queue-algorithm.md)). |
| **CallEvent** | `entry`, `type` ∈ {CALL, RECALL, SKIP, NO_SHOW, SERVE_START, SERVE_END, TRANSFER, HOLD, RELEASE, REINSTATE}, `staff_id`, `service_point`, `at`, `note` | Tambah-sahaja (append-only); sumber bagi KPI. |
| **PatientToken** | `id` (id awam, migrasi V14), `token_hash`, `scope` ∈ {VISIT, APPOINTMENT, COMPANION}, `visit` atau `appointment`, `issued_via` ∈ {KIOSK, SMS, COUNTER, SELF_QR, LOOKUP}, `expires_at` (= `TOKEN_EXPIRY`), `revoked`, `revoked_at` (V14) | REQ-13. Token COMPANION (REQ-57) ialah pautan baca sahaja kepada sesuatu lawatan, dicipta oleh pesakit dengan token lawatan (API-P19): awalan `pc_`, `expires_at` disalin daripada token lawatan, maksimum `COMPANION_MAX` yang belum dibatalkan bagi setiap lawatan; `revoked_at` ditetapkan apabila pesakit membatalkannya. `id` membolehkan pesakit menyenarai dan membatalkan pautan tanpa melihat hash-nya. Indeks pada `(visit, scope)`. Peraturan dalam [08 §3](08-security-pdpa.md). |
| **PushSubscription** | `visit`, `endpoint`, `p256dh`, `auth`, `user_agent`, `companion_token` (V14; ditetapkan apabila didaftarkan dengan pautan peneman), `created_at`, `expires_at` | REQ-36. Maksimum 5 bagi setiap lawatan, termasuk telefon peneman (REQ-57). Dipadam bersama tetingkap pengekalan lawatan, dan serta-merta apabila pautan peneman berkenaan dibatalkan. |
| **PatientPushSubscription** | `patient`, `endpoint`, `p256dh`, `auth`, `language`, `user_agent`, `failures`, `created_at`, `last_used_at` | Langganan Web Push peringkat pesakit untuk peringatan temujanji (REQ-54, migrasi V12), didaftarkan dari penjejak dengan token lawatan (API-P17) supaya peringatan boleh sampai ke telefon sebelum lawatan seterusnya wujud. Satu baris bagi setiap `(patient, endpoint)`: satu telefon boleh berkhidmat untuk beberapa pesakit (telefon ibu bapa). Maksimum 5 bagi setiap pesakit. Dipadam apabila perkhidmatan push menjawab GONE atau selepas lima FAILED berturut-turut; `last_used_at` ditetapkan apabila SENT; dibuang apabila tidak digunakan mengikut [08 §7](08-security-pdpa.md). Pelayar tidak pernah melihat id pesakit. |
| **ReminderSent** | `facility`, `patient`, `service_date`, `kind` (APPOINTMENT_REMINDER), `appointment` (yang paling awal pada hari itu), `visit` (lawatan PLANNED, jika ada), `station` (klinik), `scheduled_at` (masa temujanji), `appointment_count`, `location_code` (lokasi pengeluaran bagi pautan), `link_kind` ∈ {DAFTAR, LANDING}, `subscriptions` (bilangan semasa dihantar), `triggered_by` ∈ {SCHEDULE, ADMIN}, `created_at` | Satu peringatan bagi setiap `(patient, service_date, kind)`: kunci idempotensi tugas harian ([07 §8](07-notifications.md), migrasi V12). Tidak membawa nama, MRN atau telefon. |
| **Notification** | `visit` atau `appointment` (sejak V12 `visit` boleh kosong dan `reminder` ditetapkan: hasil penghantaran bagi ReminderSent), `kind` ∈ {REMINDER_3D, REMINDER_1D, FIVE_LEFT, CALLED, RECALLED, RESCHEDULE_ACK, VISIT_DONE, APPOINTMENT_REMINDER (bentuk REMINDER_1D yang dibina, REQ-54)}, `channel` ∈ {PUSH, SMS, WHATSAPP}, `status` (§3.4), `scheduled_at`, `sent_at`, `delivered_at`, `provider_ref`, `fallback_of`, `language` | [07](07-notifications.md). |
| **LocationCheck** | `facility`, `visit` (lawatan PLANNED atau baharu, jika ada), `appointment` (apabila mendaftar masuk daripada carian), `outcome` ∈ {VERIFIED, OUTSIDE_GEOFENCE, LOW_ACCURACY}, `distance_bucket` (jalur 100 m hingga 1 km, kemudian 1–5 km dan 5 km+), `accuracy_m` (seperti dilaporkan oleh pelayar, dibundarkan ke atas kepada 10 m), `created_at` | Satu baris bagi setiap cubaan daftar masuk melalui lokasi (REQ-56, migrasi V13, API-P18). **Tiada koordinat** disimpan: latitud dan longitud digunakan dalam memori untuk jarak dan kemudian dibuang ([08 §5](08-security-pdpa.md)). Pengekalan dicadangkan 90 hari (OQ-30). |
| **Feedback** | `visit`, `score` 1–5, `comment` (pilihan, tiada PII), `at` | REQ-10. |

### 2.4 Integrasi dan platform

| Entiti | Atribut utama | Nota |
|---|---|---|
| **IntegrationMessage** | `direction` ∈ {IN, OUT}, `msg_type` (SIU^S12…), `control_id` (unik bagi setiap arah), `received_at`, `payload_ref`, `status` ∈ {RECEIVED, APPLIED, FAILED, DEAD_LETTER, SENT, ACKED}, `retries`, `error`, `reference_text` | REQ-30; [05](05-his-integration.md). |
| **OutboxEvent** | `seq` (monotonik, = `id` SSE), `aggregate_type`, `aggregate_id`, `event_type` (nama EV-/MSG-), `payload`, `created_at`, `published_at` | Sumber event tunggal untuk SSE, penghantaran keluar ke HIS dan notifikasi ([ADR-0005](../../adr/0005-transactional-outbox-single-event-source.md)). |
| **AuditLog** | `at`, `actor_type` ∈ {STAFF, DEVICE, PATIENT_TOKEN, SYSTEM, HIS}, `actor_id`, `action`, `target_type`, `target_id`, `before`, `after`, `request_id` | Ditulis dalam transaksi yang sama dengan setiap arahan staf (REQ-24). |
| **StationAlert** | `facility`, `station`, `kind` ∈ {WAIT, QUEUE_LENGTH}, `value` (semasa dinaikkan: minit atau entri), `peak_value`, `threshold` (yang berkuat kuasa semasa dinaikkan), `raised_at`, `cleared_at`, `cleared_value` | Amaran kapasiti (REQ-52, migrasi V11, [02 §11](02-queue-algorithm.md)); paling banyak satu aktif (`cleared_at` kosong) bagi setiap stesen dan jenis; disimpan sebagai sejarah. |
| **KpiSnapshot** | `facility`, `station`, `period_start`, `period_end`, `metric`, `value_p50`, `value_p90`, `count` | Dimaterialisasikan untuk dashboard dan laporan (REQ-31, REQ-32). |
| **StationWaitProfile** | `station`, `dow` (ISO 1 = Isnin .. 7 = Ahad), `hour` (tempatan 0..23), `samples`, `days`, `service_median_min`, `service_p80_min`, `wait_samples`, `wait_median_min`, `wait_p80_min`, `throughput_per_hour`, `open_points`, `window_from`, `window_to`, `built_at`; kunci `(station, dow, hour)` | Profil masa menunggu sejarah di belakang ramalan (REQ-58, migrasi V15, [02 §7.1](02-queue-algorithm.md)): agregat bagi `PREDICTION_HISTORY_WEEKS` minggu terakhir sahaja, tiada rujukan lawatan, entri atau pesakit. Dibina semula setiap malam dan oleh API-A26; dibaca oleh API-A25. |

## 3. Mesin keadaan

Jadual peralihan adalah rujukan berwibawa (authoritative); gambar rajah hanya sebagai ilustrasi.

### 3.1 Visit

```mermaid
stateDiagram-v2
  [*] --> PLANNED : temujanji untuk service_date
  PLANNED --> CHECKED_IN : daftar masuk (kiosk/kaunter/QR sendiri)
  CHECKED_IN --> IN_PROGRESS : QueueEntry pertama CALLED
  IN_PROGRESS --> COMPLETED : semua langkah DONE atau SKIPPED
  CHECKED_IN --> ABANDONED : sapuan akhir hari
  IN_PROGRESS --> ABANDONED : sapuan akhir hari
  PLANNED --> CANCELLED : semua temujanji dibatalkan
  CHECKED_IN --> CANCELLED : pembatalan oleh staf
  IN_PROGRESS --> CANCELLED : pembatalan oleh staf
```

| Dari | Pencetus | Syarat | Ke | Kesan |
|---|---|---|---|---|
| — | temujanji pertama bagi `(patient, facility, service_date)` diterima | tiada | PLANNED | Baris Visit wujud sebelum daftar masuk supaya *Temujanji saya* dan peringatan boleh merujuknya (REQ-06, REQ-02). Walk-in melangkau langkah ini dan diwujudkan sebagai CHECKED_IN. |
| PLANNED | daftar masuk | dalam tetingkap daftar masuk atau `allow_early_by` ditetapkan, atau walk-in | CHECKED_IN | Perjalanan dibina ([03](03-journey-rules.md)), entri pertama diwujudkan, tiket dikeluarkan, token dikeluarkan, `MSG` visit.checked_in. |
| CHECKED_IN | QueueEntry pertama → CALLED | — | IN_PROGRESS | Pemasa door-to-doctor bermula semasa daftar masuk, bukan di sini. |
| IN_PROGRESS | JourneyStep terakhir DONE atau SKIPPED | tiada langkah PLANNED/READY/ACTIVE yang berbaki | COMPLETED | `closed_at`; notifikasi VISIT_DONE; ringkasan SIU^S14. |
| CHECKED_IN, IN_PROGRESS | sapuan akhir hari pada tengah malam fasiliti | langkah terbuka masih berbaki | ABANDONED | Entri CANCELLED; token dibatalkan (EC-10). |
| mana-mana bukan terminal | pembatalan oleh staf atau semua temujanji CANCELLED | — | CANCELLED | Entri CANCELLED; notifikasi CANCELLED. |

Keadaan terminal: COMPLETED, ABANDONED, CANCELLED. Lawatan yang terminal membatalkan token-tokennya.

### 3.2 QueueEntry

```mermaid
stateDiagram-v2
  [*] --> WAITING : langkah READY, stesen OPEN
  WAITING --> CALLED : call-next
  CALLED --> CALLED : recall (call_count < MAX_CALLS)
  CALLED --> SKIPPED : skip
  SKIPPED --> CALLED : recall
  CALLED --> NO_SHOW : no-show (call_count >= MAX_CALLS, staf, atau peraturan automatik)
  CALLED --> WAITING : diulang giliran automatik (sekali)
  SKIPPED --> NO_SHOW : no-show
  NO_SHOW --> CALLED : recall oleh staf (reinstate)
  NO_SHOW --> WAITING : pesakit daftar masuk semula
  CALLED --> SERVING : serve-start
  SERVING --> DONE : serve-complete
  WAITING --> TRANSFERRED : transfer
  CALLED --> TRANSFERRED : transfer
  WAITING --> CANCELLED : lawatan dibatalkan / stesen ditutup
  CALLED --> CANCELLED : lawatan dibatalkan
```

| Dari | Pencetus | Syarat | Ke | Kesan |
|---|---|---|---|---|
| — | JourneyStep menjadi READY | stesen OPEN | WAITING | Tiket diagihkan dalam transaksi yang sama (mengguna semula nombor lawatan apabila `ticket_scope` = FACILITY, lihat [02 §8](02-queue-algorithm.md)); `joined_at` = sekarang; peraturan lewat tiba digunakan (`late_min`, pemberat standard, [02 §6.2](02-queue-algorithm.md)); EV queue.updated. |
| WAITING | call-next oleh staf | entri berada di hadapan sekali dalam susunan ([02 §3](02-queue-algorithm.md)) | CALLED | `call_count` = 1, `last_called_at`, `service_point` ditetapkan; CallEvent CALL; EV entry.called, display.announce; Notification CALLED. |
| CALLED | recall oleh staf | `call_count` < `MAX_CALLS` | CALLED | `call_count` + 1; CallEvent RECALL; EV entry.recalled; Notification RECALLED. |
| CALLED | skip oleh staf | — | SKIPPED | Dikira sebagai satu percubaan panggilan; CallEvent SKIP; titik servis dibebaskan; paparan beralih ke nombor seterusnya. |
| CALLED, SKIPPED | no-show oleh staf, atau percubaan recall apabila `call_count` ≥ `MAX_CALLS` | — | NO_SHOW | `held` = true; CallEvent NO_SHOW; EV entry.no_show; dikeluarkan daripada paparan; Appointment kekal CHECKED_IN. |
| CALLED | sapuan tidak hadir automatik, kali pertama ([02 §6.1](02-queue-algorithm.md)) | peraturan stesen hidup, `auto_requeue_once`, `requeue_count` = 0, dipanggil ≥ `auto_no_show_after_calls` kali, `CALL_TIMEOUT_MIN` sejak panggilan terakhir | WAITING | Tiket sama; `joined_at` = sekarang (hujung susunan); `call_count` = 0; `requeue_count` + 1; titik servis dibebaskan; CallEvent SKIP (`AUTO_REQUEUE`); EV queue.updated; audit aktor SYSTEM (REQ-50). |
| CALLED | sapuan tidak hadir automatik, kali berikutnya atau ulang giliran dimatikan | seperti di atas, tanpa syarat ulang giliran | NO_SHOW | Seperti no-show oleh staf; CallEvent NO_SHOW (`AUTO`); EV entry.no_show; audit aktor SYSTEM. |
| SKIPPED, NO_SHOW | recall oleh staf | hari servis yang sama | CALLED | CallEvent REINSTATE kemudian CALL; `call_count` diteruskan. |
| NO_SHOW | pesakit daftar masuk semula (kiosk/kaunter/QR sendiri) | hari servis yang sama | WAITING | `joined_at` = sekarang (kehilangan tempat; EC-09); `call_count` = 0. |
| CALLED | serve-start oleh staf (bilik boleh melakukannya secara tersirat semasa panggilan) | — | SERVING | `served_start`; CallEvent SERVE_START. |
| SERVING | serve-complete oleh staf | — | DONE | `served_end`; CallEvent SERVE_END; langkah DONE; langkah seterusnya dinilai → READY; MSG visit.step_completed → SIU^S14; EV entry.done. |
| WAITING, CALLED | transfer oleh staf ke stesen T | T OPEN | TRANSFERRED | Entri baharu di T (EC-08); CallEvent TRANSFER. |
| WAITING, CALLED, SKIPPED, NO_SHOW | Visit CANCELLED atau ABANDONED, atau stesen CLOSED dengan pilihan EC-07 "batal" | — | CANCELLED | Tiada CallEvent; EV queue.updated. |

Entri farmasi turut membawa `pharmacy_stage`: SCREENING → PREPARATION → READY → (CALLED → SERVING → DONE menetapkan DISPENSED). Entri farmasi **tidak layak** untuk call-next sehingga `pharmacy_stage` = READY (REQ-16). `WAITING` ialah status entri sepanjang tiga peringkat pertama.

### 3.3 Appointment (mencerminkan HIS, dengan tambahan QMS)

| Dari | Pencetus | Ke |
|---|---|---|
| — | SIU^S12 temujanji baharu | SCHEDULED |
| SCHEDULED | pesakit mengesahkan (REQ-02) | CONFIRMED |
| SCHEDULED, CONFIRMED | pesakit memohon tarikh baharu | RESCHEDULE_REQUESTED (staf HIS bertindak dalam HIS) |
| SCHEDULED, CONFIRMED, RESCHEDULE_REQUESTED | daftar masuk Lawatan meliputi temujanji ini | CHECKED_IN |
| CHECKED_IN | JourneyStep yang sepadan DONE | FULFILLED |
| SCHEDULED, CONFIRMED | akhir hari servis tanpa daftar masuk | NO_SHOW |
| mana-mana | SIU^S13 jadual semula (`his_appt_id` baharu atau waktu baharu) | RESCHEDULED (digantikan) |
| mana-mana | SIU^S15 batal | CANCELLED |

### 3.4 Notification

| Dari | Pencetus | Ke |
|---|---|---|
| — | peraturan jadual tercetus ([07](07-notifications.md)) | SCHEDULED |
| SCHEDULED | tiba masanya dan saluran tersedia | QUEUED |
| QUEUED | pembekal menerima | SENT |
| SENT | resit penghantaran | DELIVERED |
| SENT | tiada resit dalam tempoh `SMS_FALLBACK_SEC` (PUSH sahaja) atau ralat pembekal | FAILED → mewujudkan Notification SMS dengan `fallback_of` |
| SCHEDULED, QUEUED | Visit terminal, atau entri tidak lagi layak | CANCELLED |
| SCHEDULED | tiada saluran (tiada telefon, tiada langganan) atau entri maya yang ditahan (hold) | SUPPRESSED (FIVE_LEFT dinilai semula semasa release) |

## 4. Invarian

| # | Invarian | Dikuatkuasakan oleh |
|---|---|---|
| INV-1 | Paling banyak satu Visit dalam keadaan bukan terminal bagi setiap `(patient, facility, service_date)`. | Indeks unik separa. Daftar masuk kedua → HTTP 409 dengan token yang sedia ada (REQ-01). |
| INV-2 | Tepat satu QueueEntry bagi setiap JourneyStep; paling banyak satu entri bukan terminal bagi setiap `(visit, station)`. | Indeks unik. |
| INV-3 | `ticket_number` unik bagi setiap `(facility, service_date, series)`; diagihkan dalam transaksi yang sama dengan entri. | Kunci baris TicketSequence ([02 §8](02-queue-algorithm.md)). |
| INV-4 | Langkah PHARMACY diwujudkan hanya daripada pesanan preskripsi HIS atau *tambah stesen* oleh staf; ia sentiasa merupakan langkah terakhir. | Peraturan journey engine LAST ([03](03-journey-rules.md)). |
| INV-5 | Langkah BILLING wujud hanya jika pesanan caj HIS wujud; ia terletak selepas langkah CLINIC yang terakhir dan sebelum PHARMACY. | Peraturan CONDITIONAL. |
| INV-6 | `series` dan `weight` ditetapkan secara kekal semasa entri diwujudkan: siri mengikut peraturan lokasi ([02 §8.2](02-queue-algorithm.md)), pemberat mengikut kategori lawatan. Penandaan sebagai kecemasan kemudian menetapkan `visit.urgent` dan menyusun semula tanpa penomboran semula; membuang kategori yang tidak dapat dibuktikan hanya mengubah pemberat entri akan datang (EC-23); pesakit lewat tiba mengambil pemberat standard, diputuskan semasa entri dicipta atau, di stesen `arrival_required`, semasa imbasan kaunter (REQ-51); satu-satunya pemberat yang mengikut jam ialah entri makmal pesakit berpuasa, `WEIGHT_PRIORITY` sehingga `FASTING_PRIORITY_UNTIL` ([02 §12](02-queue-algorithm.md), REQ-61). | Pewujudan entri; [02 §3](02-queue-algorithm.md); [ADR-0011](../../adr/0011-prefix-fixed-at-creation.md), [ADR-0018](../../adr/0018-ticket-series-per-issuing-location.md). |
| INV-7 | Setiap PatientToken tamat tempoh pada `TOKEN_EXPIRY` bagi `service_date`-nya dalam zon waktu fasiliti; Lawatan yang terminal membatalkan token-tokennya. | Pengeluaran token; sapuan. |
| INV-8 | QMS tidak sekali-kali menulis ke jadual HIS; HIS hanya menerima mesej SIU^S14. | [ADR-0010](../../adr/0010-queue-numbers-in-qms-his-holds-visit-id.md). |
| INV-9 | Payload untuk TV, pintu bilik dan `GET /public/tickets` mengandungi nombor giliran, stesen dan titik servis sahaja; tidak sekali-kali nama, MRN atau IC. | Projeksi paparan ([08](08-security-pdpa.md)). |
| INV-10 | Setiap arahan staf menulis satu baris AuditLog dalam transaksi yang sama. | Pengendali arahan. |
| INV-11 | `seq` OutboxEvent meningkat secara ketat bagi setiap fasiliti dan merupakan `id` SSE; pengguna (consumer) memainkan semula daripada `Last-Event-ID`. | Relay outbox ([ADR-0005](../../adr/0005-transactional-outbox-single-event-source.md)). |
| INV-12 | JourneyStep boleh menjadi READY hanya apabila setiap langkah `depends_on` adalah DONE atau SKIPPED dan stesennya OPEN. | Journey engine. |

## 5. Nilai terbitan

| Nilai | Definisi | Digunakan oleh |
|---|---|---|
| Door-to-doctor | `Visit.opened_at` → `SERVE_START` pertama di stesen CLINIC | REQ-31 |
| Masa menunggu (stesen) | `QueueEntry.joined_at` → `CALL` pertama | REQ-31, anggaran |
| TAT farmasi | RDE diterima → `SERVE_END` di PHARMACY | REQ-23, REQ-31 |
| Jumlah masa di hospital | `Visit.opened_at` → `closed_at` | REQ-10 |
| Kadar no-show | Temujanji NO_SHOW ÷ temujanji yang dijadualkan, bagi setiap klinik setiap hari | REQ-31 |
| Tahap kepenuhan | Entri PHYSICAL dalam WAITING atau CALLED di sesuatu stesen ÷ `waiting_capacity` | [02 §4](02-queue-algorithm.md) |
| Ralat ramalan | \|`QueueEntry.predicted_wait_min` − (`joined_at` → `CALL` pertama)\| pada panggilan pertama, farmasi dikecualikan | `qms_prediction_abs_error_minutes` ([02 §7.1](02-queue-algorithm.md), [09 §4](09-nfr-operations.md)) |
| Pengambilan sampel makmal | `LabOrder.collected_at` − `QueueEntry.joined_at` di stesen LAB; TAT makmal = `collected_at` → `result_ready_at` | REQ-61 (TAT belum ada pada dashboard) |

## 6. Pengecam yang dipaparkan kepada orang

- **ID Lawatan** dipaparkan sebagai nombor giliran pertama pesakit pada hari tersebut (cth. A1024) supaya hanya ada satu nombor untuk diingati; secara dalaman Lawatan mempunyai UUID sendiri dan entri yang kemudian boleh membawa nombor yang sama apabila `ticket_scope` = FACILITY ([02 §8](02-queue-algorithm.md), OQ-05).
- **MRN** hanya muncul pada skrin staf. **IC** tidak sekali-kali dipaparkan sepenuhnya; daftar masuk sendiri memaparkan nama yang disamarkan (REQ-05).

## 7. Set data sampel kanonik

Semua dokumen, fixture dan prototaip akan datang menggunakan set data ini supaya contoh-contoh adalah selaras (menggantikan sampel yang tidak konsisten pada kanvas prototaip). Nama adalah rekaan. Masa snapshot **09:41, Isnin 8 Disember 2026**, fasiliti HSI.

**Stesen** (semuanya OPEN): LAB-01 Makmal darah (6 kaunter, 07:30–16:30, kap 60) · CLN-ORT Klinik Ortopedik (Bilik 1–5, 08:00–13:00, kap 45) · CLN-MED Klinik Perubatan (8 bilik, 08:00–16:00, kap 70) · CLN-EYE Klinik Mata (4 bilik, kap 30) · CLN-OG Klinik O&G (4 bilik, kap 30) · BIL-01 Kaunter Hasil (3 kaunter, 08:00–16:30, kap 40) · PHM-OP Farmasi pesakit luar (Kaunter C1–C4, 08:00–17:00, kap 80) · REG-01 Pendaftaran, lokasi pengeluaran REG-MAIN (Kaunter 1–10: siri A di 1–4, B di 5–7, C di 8–10, [02 §8.6](02-queue-algorithm.md)).

| MRN | Pesakit | Umur/Jantina | Kategori | Tiket | Perjalanan (✓ selesai, ● semasa, ○ seterusnya) | Keadaan pada 09:41 |
|---|---|---|---|---|---|---|
| HSI10255 | NUR AINA BINTI KAMAL | 34 F | Standard | **A1024** | ✓ LAB-01 · ● CLN-ORT · ○ PHM-OP | WAITING di CLN-ORT, 7 di hadapan, angg. ~25 min |
| HSI10241 | AHMAD SABRI BIN YUSOF | 68 M | Warga emas (P) | **P0024** | ✓ LAB-01 · ● CLN-ORT · ○ PHM-OP | WAITING di CLN-ORT, seterusnya untuk dipanggil |
| HSI10266 | KHAIRUL ANUAR BIN HASSAN | 38 M | Standard | **A1031** | ✓ LAB-01 · ● CLN-ORT · ○ PHM-OP | CALLED 09:41 ke Bilik 3 |
| HSI10262 | LIM WEI JIAN | 45 M | Standard | **A1033** | ● LAB-01 · ○ CLN-OG · ○ PHM-OP | WAITING di LAB-01 |
| HSI10290 | SITI HAJAR BINTI OMAR | 61 F | Warga emas (P) | **P0031** | ● CLN-ORT · ○ PHM-OP | WAITING di CLN-ORT, temujanji 10:30 |
| HSI10233 | TAN MEI LING | 57 F | Standard | **A1029** | ✓ CLN-MED · ● PHM-OP | Peringkat PHARMACY READY, CALLED ke C2 (kaunseling) |
| HSI10236 | MOHD FAIZAL BIN RAHIM | 40 M | Standard | **A1030** | ✓ CLN-EYE · ● BIL-01 · ○ PHM-OP | WAITING di BIL-01 (caj telah direkodkan) |
| HSI10270 | RAJESWARI A/P MUTHU | 52 F | OKU (P) | **P0027** | ✓ CLN-MED · ● PHM-OP | Peringkat PHARMACY SCREENING |
| HSI10281 | MOHD HAFIZ BIN ISMAIL | 29 M | Standard | **A1040** | ✓ LAB-01 · ● CLN-ORT | WAITING di CLN-ORT, temujanji 10:15 |
| HSI10301 | HASNAH BINTI ALI | 72 F | Warga emas (P) | — | ○ CLN-ORT 11:30 | Temujanji SCHEDULED, belum daftar masuk (tetingkap dibuka 10:30) |

Paparan pada 09:41: TV CLN-ORT "Kini memanggil A1031 · Bilik 3"; terkini A0998 Bilik 1, A1012 Bilik 5, P0021 Bilik 2, A1005 Bilik 4. Pintu Bilik 3: semasa A1031; seterusnya P0024, A1033 (tidak: A1033 berada di makmal), jadi **seterusnya P0024, A1024, A1040**.

---
*Keperluan diliputi: REQ-50, REQ-51 (medan peraturan giliran), REQ-52 (StationAlert), REQ-58 (StationWaitProfile, `predicted_wait_min`), REQ-61 (LabOrder, LabOrderTest, pemberat berpuasa dalam INV-6), REQ-01, REQ-16 (sisi entiti), REQ-18 (penetapan siri dan pemberat), REQ-38 (entiti siri), REQ-19 (keunikan), REQ-20 (keadaan), REQ-37 (INV-9), REQ-44 (rehat titik servis), REQ-56 (geofence Facility, LocationCheck), REQ-57 (token peneman).*
