# 05 · Integrasi HIS

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** apa yang QMS tukar ganti dengan HIS, dalam bentuk apa, melalui komponen mana, dan apa yang berlaku apabila HIS tidak tersedia. Juga kontrak event kanonik (`MSG-nn`) yang digunakan `his-adapter` untuk berkomunikasi dengan `qms-core`, titik tangkap di sisi HIS, mock adapter yang digunakan oleh walking skeleton, dan senarai semak spesifikasi antara muka dalaman.

**Disemak 6 Dis 2026** selepas ketua projek mengesahkan bahawa pasukan projek menyelenggara HIS (kod sumber di `C:\hsi\hiskkm`) dan selepas tinjauan kod terhadap sumber tersebut. Rekod keputusan: [ADR-0017](../../adr/0017-in-house-his-integration.md).

## 1. Prinsip

1. **Adapter + lapisan anti-korupsi.** Semua kod khusus HIS berada dalam `his-adapter` dan dalam satu modul QMS kecil yang terasing di dalam binaan HIS. `qms-core` hanya melihat event kanonik ([ADR-0004](../../adr/0004-his-events-via-rabbitmq-canonical-contract.md)).
2. **Ikut corak HIS sendiri.** HIS sedia ada menyerahkan data kepada sistem lain melalui jadual pementasan (`his_lis_mirth`, `spp_phis_mirth`, `his_ris_mirth`, …) yang ditulis dalam transaksi JDBC yang sama dengan perubahan perniagaan dan di-poll oleh Mirth Connect. QMS menambah satu lagi jadual seumpama itu. Tiada penghuraian HL7 diperlukan pada laluan masuk.
3. **QMS tidak sekali-kali menulis ke jadual HIS sedia ada** (INV-8). Dua jadual milik QMS di dalam skema HIS, yang ditulis hanya oleh kod HIS (outbox) atau hanya oleh adapter (pautan lawatan), merupakan keseluruhan jejaknya.
4. **Model kanonik sejajar dengan MY Core.** Nama dalaman mengikut sumber FHIR R4 seperti yang diprofilkan oleh panduan pelaksanaan MY Core Malaysia, supaya fasad FHIR boleh didedahkan kemudian tanpa pemodelan semula.
5. **Idempoten dan boleh dimain semula.** Setiap baris outbox disimpan, dinyahgandakan (dedupe) mengikut id transaksinya, digunakan sebagai upsert, dan boleh dimain semula.

## 2. Apa yang ditetapkan oleh tinjauan kod

| Topik | Dapatan | Implikasi |
|---|---|---|
| Stack | Maven; Java 8; Vaadin 7.6.5 (tiada `@Push` digunakan, polling melalui `UI.setPollInterval`); Hibernate 5.1 dengan pemetaan XML; WildFly 14; satu WAR (`ROOT.war`) dan satu pangkalan data MySQL bagi setiap hospital, dipilih mengikut `HOSPITAL_CODE` | `qms-client` mesti Java 8 tanpa Spring; skrin Vaadin melakukan polling ke QMS ([06 §6](06-screens.md)) |
| Pangkalan data | **MySQL** (`MySQLDialect`, Connector/J 5.1.43); pool c3p0; tiada alat migrasi; skema berada dalam pangkalan data dan fail `.hbm.xml` | Jadual milik QMS dicipta oleh skrip SQL berversi dalam keluaran HIS; CDC (Debezium MySQL) hanya mungkin jika DBA mengaktifkan binlog baris, maka ia kekal sebagai fallback (OQ-09) |
| Laluan tulis | Encounter, pesanan makmal, preskripsi dan pengebilan ditulis melalui **SQL JDBC binaan tangan** pada sambungan yang dipinjam daripada sesi Hibernate (`process\*Process` → `db\*DB`); temujanji melalui fasad Hibernate | Pendengar event Hibernate akan terlepas kebanyakan event; titik tangkap mesti ditambah dalam kelas process dan DB (§3) |
| Preseden outbox | `MirthTransactionDBremote` memasukkan baris ke dalam jadual `*_mirth` (`txn_no, txn_id, encounter_id, patient_id, order_id, item_id, txn_type, txn_code, txn_sts='0', repeatition, error_msg, created_*`) dalam transaksi yang sama; Mirth Connect melakukan polling terhadapnya (ADT, ORM, APTN/APTR, PHIS) | Outbox QMS `his_qms_mirth` meniru bentuk ini dan diletakkan di sebelah sisipan sedia ada |
| Medan giliran sedia ada | Lajur integer `qms_no` pada `encounters`, `orders`, `order_med_item`, ditaip secara manual pada `EncounterPagesView`; `token_no` radiologi; tiada jadual giliran; tiada integrasi iQMS | Jangan bebankan `qms_no` dengan makna baharu; tambah `qms_visit_link` (§4). `qms_no` mungkin kemudian memaparkan nombor giliran QMS yang dibaca daripada jadual pautan |
| Temujanji | `app_reservations_new` (`reserve_id`, `person_id`, `resource_code`, `schedule_code`, `discipline_code`, `reserve_date`, `reserve_index`, `reserve_confirmed`, `reserve_noshow`, `reserve_cancelled`, `urgency_flag`, `encounter_id`); `app_resources` / `app_schedules` memberikan sumber klinik dan sesi | Temujanji ↔ `reserve_id`; pemetaan stesen daripada `resource_code`/`discipline_code`/`location_code` (OQ-12) |
| Pesakit | `persons` (`person_name`, `person_birthdate`, `person_new_ic`, `person_cur_phone_mobile`, **`person_is_oku`**), `patients` (`patient_mrn`) ; kehamilan hanya pada `order_master.pregnant` | Keutamaan OKU adalah automatik daripada HIS; warga emas daripada tarikh lahir; mengandung daripada bendera pesanan aktif atau ditetapkan di kaunter (OQ-08 dijawab) |
| Encounter | `encounters` (`encounter_id`, `patient_id`, `location_code`, `discipline_code`, `encounter_timestamp`, `encounter_status`, `qms_no`); `enc_seenby` (`seenby_datetime` = doktor telah melihat pesakit) | Event kehadiran pada `insertEncounter`; door-to-doctor boleh disemak silang dengan `enc_seenby` |
| Makmal | `order_master` / `orders` / `order_lab_item` dengan medan status dan pembayaran; `SpecimenProcess` mengendalikan pengambilan dan penerimaan | Event pesanan makmal pada `DoMainSubmitCreateOrderLab`; spesimen diambil = langkah makmal selesai |
| Preskripsi | `order_med_item` (`status_code`, `payment_status`, `qms_no`, `arrival_timestamp`); penyiapan pendispensan nampaknya berada dalam **PHIS** luaran (serahan `spp_phis_mirth`), bukan dalam HIS | Event preskripsi pada `DoMainSaveCreateOrderMed`; "ubat sedia" kekal sebagai tindakan ahli farmasi dalam konsol QMS (REQ-23); suapan PHIS adalah pilihan (OQ-16) |
| Pengebilan | `bill_master` / `bill_detail` / `bill_payment` dengan `payment_status`; ditulis semasa pendaftaran dan oleh `GenerateBilling` | Event caj pada `insertBillDetail` / `GenerateBilling.DoMain`; event pembayaran pada `insertBillPayment` (OQ-06 dijawab) |
| Identiti | Klien CAS 3.2.1 dengan pengesah CAS 2.0; hanya `request.getRemoteUser()` digunakan (= `userid.uid_userid`); peranan, disiplin, lokasi dan `sessionLocation` mesin log masuk datang daripada sesi HIS | QMS menerima nama pengguna yang bertindak dan lokasi sesi daripada header `qms-client`; tiada atribut CAS diperlukan ([08 §2](08-security-pdpa.md)) |
| HTTP keluar | Jersey 2.28 dan Apache HttpClient 4.5 sudah ada; gateway SMS dan Twilio sudah dipanggil daripada HIS | `qms-client` menggunakan Jersey atau HttpClient; laluan SMS adalah calon untuk gateway QMS (OQ-04) |
| Titik lekap UI | Grid kad `PatientDashboardView` (`dashboardPanels`) dan `PatientHeader`; senarai kerja `TodayEncounterView`, `TodayAppointmentView`, `PharmacyOrderList`; skrin baharu memerlukan kelas View serta baris `ref_main_menu` dan `main_menu_access` | Lihat [06 §6](06-screens.md) |
| MyKad | Skrip pembaca MyKad (`readMykad.js`) dan agen mesin localhost sudah wujud untuk PC log masuk HIS | Guna semula untuk kiosk (E3.8) |

## 3. Masuk: HIS → QMS melalui `his_qms_mirth`

### 3.1 Jadual (milik QMS, dalam skema HIS)

| Lajur | Jenis | Nota |
|---|---|---|
| `txn_no` | bigint auto-increment | Kunci primer; kunci susunan untuk relay |
| `txn_id` | varchar(64) | Kunci idempotency: `<txn_type>-<source id>-<millis>` |
| `txn_type` | varchar(16) | Jenis event, dinamakan dengan perbendaharaan kata HL7 untuk kesinambungan: `SIU_S12`, `SIU_S13`, `SIU_S15`, `ADT_A04`, `ADT_A08`, `ORM_O01`, `RDE_O11`, `DFT_P03`, `PAY_P05`, `ENC_A01` (kehadiran) |
| `person_id`, `patient_id`, `encounter_id`, `reserve_id`, `order_id`, `item_id`, `bill_master_id` | bigint, boleh null | Kunci HIS yang dirujuk oleh event; relay membaca baris semasa daripada view baca-sahaja, maka outbox membawa kunci, bukan salinan |
| `txn_sts` | char(1) | `0` baharu, `1` telah di-relay, `9` gagal (seperti jadual `*_mirth`) |
| `repeatition` | int | Cubaan relay |
| `error_msg` | varchar(500) | Ralat relay terakhir |
| `created_by`, `created_date` | varchar, datetime | Ditetapkan oleh HIS |
| `relayed_date` | datetime | Ditetapkan oleh relay |

### 3.2 Titik tangkap (perubahan kod HIS, semuanya di dalam transaksi sedia ada)

| Event (`txn_type`) | Tempat sisipan | Event kanonik |
|---|---|---|
| `ADT_A04` / `ADT_A08` pesakit didaftar atau dikemas kini | Laluan simpan person dan patient (view pendaftaran → `PatientEncounterDB`, fasad person) | MSG-01 |
| `SIU_S12` / `SIU_S13` / `SIU_S15` temujanji dicipta, dijadualkan semula, dibatalkan | `AppReservationsFacade.saveAppointment`, `rescheduleAppointment`, `nextAppointment`, `cancelReservations`, `deleteReservations`; `ReservationProcess.insertNewAppointment`; `PatientEncounterDB.insertAppReservations` (di sebelah baris mirth `APTN`/`APTR` sedia ada) | MSG-02 / MSG-03 |
| `ENC_A01` kehadiran (encounter dibuka) | `PatientEncounterProcess.insertOP*`, `insertED`, `insertSC*` dan yang seumpamanya, serta-merta selepas `insertEncounter` memulangkan `encounter_id` (tempat yang sama dengan `insertHisLis` / `insertECGADT`) | MSG-02 (status CHECKED_IN di HIS) dan digunakan untuk merekonsiliasi walk-in (EC-02) |
| `ORM_O01` pesanan makmal dibuat atau dibatalkan | `CreateLabOrderProcessRemote.DoMainSubmitCreateOrderLab` di sebelah sisipan mirth `ORM_LAB`; laluan pembatalan | MSG-04 / MSG-05 |
| `SPM_COLLECTED` spesimen diambil (pilihan, Fasa 2) | Pengambilan dan penerimaan dalam `SpecimenProcess` | isyarat langkah makmal selesai; hari ini "Sampel diambil" pada konsol makmal (API-S28) merekodkan pengambilan sebagai ganti (OQ-31) |
| `ORU_R01` keputusan makmal sedia (Fasa 2, REQ-61) | Perlu ditetapkan (OQ-31): laluan pengesahan keputusan dalam HIS, atau pulangan LIS yang dibaca daripada `his_lis_mirth` | MSG-09 |
| `RDE_O11` preskripsi dikeluarkan, diubah, dibatalkan | `CreateOrderMedProcessRemote.DoMainSaveCreateOrderMed`, `DoUpdateModifyActiveorder`, `DoUpdateDrugCancellation` | MSG-06 |
| `DFT_P03` caj dicatat | `BillDetailDB.insertBillDetail`, `GenerateBilling.DoMain`, `PatientEncounterProcess.insertGetBillMaster` | MSG-07 |
| `PAY_P05` pembayaran diterima | `BillPaymentDB.insertBillPayment`, `PatientEncounterDB.insertBillPaymentWithReceipt` | Varian MSG-08: langkah Kaunter Hasil boleh dilangkau apabila sudah dibayar |

Satu pembantu, `QmsOutboxDB.insert(conn, txnType, keys...)`, yang diletakkan dalam modul backend HIS di sebelah `MirthTransactionDBremote`, merupakan satu-satunya kod baharu yang dipanggil oleh setiap titik tangkap. Varian "Remote" pendua bagi kelas process diinstrumen pada varian yang sedang digunakan (senarai risiko tinjauan).

### 3.3 Relay

`his-adapter` melakukan polling terhadap `his_qms_mirth` di mana `txn_sts = '0'` setiap 5 s (boleh dikonfigurasi), membaca baris yang dirujuk melalui **view baca-sahaja** (`v_qms_person`, `v_qms_appointment`, `v_qms_encounter`, `v_qms_order`, `v_qms_med_item`, `v_qms_bill`) yang hanya mendedahkan medan dalam §5, membina event kanonik, menerbitkannya, dan menanda baris tersebut `1`. Kegagalan menambah `repeatition`, menyimpan `error_msg`, dan selepas tiga cubaan menetapkan `9` serta membangkitkan amaran monitor; admin boleh mencuba semula daripada SCR-18.

Saluran Mirth Connect boleh melakukan relay yang sama jika pihak operasi lebih memilihnya (OQ-17); bentuk jadual membolehkan kedua-dua pilihan tanpa perubahan HIS.

## 4. Keluar: QMS → HIS melalui `qms_visit_link`

| Lajur | Jenis | Nota |
|---|---|---|
| `encounter_id` | bigint | Kunci primer bersama `station_code`; null sehingga encounter HIS wujud |
| `reserve_id` | bigint, boleh null | Temujanji yang berkaitan dengan baris ini |
| `qms_visit_id` | char(36) | UUID Lawatan QMS |
| `ticket_no` | varchar(8) | cth. `A1024` |
| `station_code` | varchar(16) | Id stesen QMS |
| `checked_in_at`, `called_at`, `serve_start_at`, `serve_end_at`, `completed_at` | datetime | Cap masa daripada MSG-10..12 |
| `service_point` | varchar(32) | Label bilik atau kaunter |
| `confirmed_at`, `reschedule_requested_at` | datetime | Daripada tindakan REQ-02, untuk `TodayAppointmentView` |
| `updated_at` | datetime | |

`his-adapter` melakukan upsert ke jadual ini daripada MSG-10..13 dengan akaun pangkalan data yang terhad kepadanya. Skrin HIS membacanya untuk memaparkan nombor giliran di sebelah encounter (menggantikan kemasukan `qms_no` secara manual pada `EncounterPagesView` dan `TodayEncounterView`). HL7 SIU^S14 tidak dihasilkan melainkan sistem lain memerlukannya kemudian.

## 5. Kontrak event kanonik (RabbitMQ)

Exchange `his.events` (topic) untuk masuk, `qms.events` untuk keluar. Routing key = nama event. Mesej ialah JSON dengan envelope ini:

```json
{
  "id": "0193f1e2-…",
  "type": "his.appointment.upserted",
  "schema_version": 1,
  "occurred_at": "2026-12-08T07:58:12+08:00",
  "facility": "HSI",
  "source": { "system": "HIS", "txn_id": "SIU_S12-88213-1765180692000", "txn_type": "SIU_S12" },
  "payload": { "his_appt_id": "88213", "mrn": "HSI10255", "station_his_code": "ORT-OPD", "scheduled_at": "2026-12-08T10:00:00+08:00", "status": "SCHEDULED" }
}
```

| Id | Routing key | Payload (medan utama) | Sumber HIS |
|---|---|---|---|
| MSG-01 | `his.patient.upserted` | `mrn, ic_hash, name, dob, sex, phone, flags[]` (OKU daripada `person_is_oku`) | `v_qms_person` |
| MSG-02 | `his.appointment.upserted` | `his_appt_id (reserve_id), mrn, station_his_code, scheduled_at, slot_index, status, urgency, encounter_id?` | `v_qms_appointment` |
| MSG-03 | `his.appointment.cancelled` | `his_appt_id, reason` | |
| MSG-04 | `his.lab.ordered` | `his_order_id, mrn, encounter_id, station_his_code, ordered_at`; sejak 11 Dis 2026 (REQ-61, migrasi V16) juga `tests[{code, name}]` (kod kosong diterima; nama sahaja, tidak sekali-kali keputusan), `fasting`, `pre_clinic` (true = dipesan lebih awal, makmal sebelum klinik; false = selepas; tiada = tidak dinyatakan), `wait_for_result` (lalai = `pre_clinic`), `priority` (ROUTINE, URGENT; STAT dikira URGENT), `his_appt_id`, `service_date` (pesanan bagi hari lain) | `v_qms_order`, `order_lab_item` |
| MSG-05 | `his.lab.cancelled` | `his_order_id` | |
| MSG-06 | `his.prescription.issued` | `his_order_id, mrn, encounter_id, items_count, issued_at, clinic_his_code, pregnant_flag` | `v_qms_med_item` |
| MSG-07 | `his.charge.posted` | `bill_master_id, mrn, encounter_id, posted_at, payment_status` | `v_qms_bill` |
| MSG-08 | `his.charge.settled` | `bill_master_id, paid_at` | |
| MSG-09 | `his.lab.result_ready` | `his_order_id, result_ready_at?`; hanya bahawa keputusan sudah tersedia, tidak sekali-kali nilai (REQ-61, dibina 11 Dis 2026: menetapkan `LabOrder.result_ready_at` dan melepaskan klinik yang menunggunya, [03 §4](03-journey-rules.md)) | laluan pengesahan keputusan, OQ-31 |
| MSG-10 | `qms.visit.checked_in` | `visit_id, ticket, mrn, his_appt_ids[], encounter_id?, checked_in_at, channel` | → `qms_visit_link` |
| MSG-11 | `qms.visit.step_completed` | `visit_id, station_code, called_at, serve_start, serve_end, service_point` | → `qms_visit_link` |
| MSG-12 | `qms.visit.completed` | `visit_id, completed_at, total_min` | → `qms_visit_link` |
| MSG-13 | `qms.appointment.confirmed` | `his_appt_id, confirmed_at` atau `reschedule_requested_at` | → `qms_visit_link` |

Peraturan: consumer adalah idempoten pada `id`; `qms-core` menggunakan MSG-01..08 sebagai upsert yang berkunci id HIS dan mengabaikan event yang lebih lama daripada `occurred_at` yang tersimpan bagi kunci yang sama (EC-05); payload tidak sekali-kali mengandungi diagnosis, nama ubat, teks bebas atau amaun caj.

## 6. Dedupe, susunan dan gangguan

- **Dedupe** pada `txn_id`; pendua disimpan sebagai pendua dan diakui (acknowledged) tanpa kesan.
- **Event luar susunan** bagi temujanji yang sama: gunakan mengikut `created_date`; event yang telah diganti dilog, tidak digunakan.
- **HIS tumpas atau outbox tersekat** (EC-04): giliran terus berjalan dengan data yang sudah diterima; baris keluar terkumpul dalam outbox QMS dan ditulis ke `qms_visit_link` apabila pangkalan data pulih; monitor memaparkan umur baris belum di-relay yang tertua; staf menambah stesen secara manual (API-S13) bagi pesakit yang pesanannya tidak tiba.
- **Adapter tumpas**: baris outbox menunggu dalam `his_qms_mirth` (status `0`) tanpa kehilangan; RabbitMQ menyimpan event yang telah diterbitkan.
- **Keluaran HIS tanpa modul QMS** (rollback versi HIS): tiada baris dihasilkan; QMS membangkitkan amaran "HIS senyap" (NFR-13).

## 7. Fallback: change data capture

Jika sesuatu titik tangkap tidak dapat diinstrumen (contohnya laluan tulis yang hanya ditemui dalam produksi), Debezium MySQL boleh membaca binlog `encounters`, `app_reservations_new`, `orders`, `order_med_item`, `bill_detail` dan `bill_payment` secara berterusan, menterjemahkan perubahan baris kepada MSG-01..08 yang sama. Ia memerlukan `binlog_format=ROW`, pengguna replikasi dan pengekalan binlog sekurang-kurangnya 24 jam (OQ-09). Polling view baca-sahaja setiap 30 s pada lajur seumpama `updated_at` adalah pilihan terakhir.

## 8. Fasad FHIR (fasa kemudian)

Pelayan HAPI FHIR R4 di dalam `his-adapter` mendedahkan sumber Patient, Appointment, ServiceRequest dan MedicationRequest baca-sahaja yang diprofilkan kepada MY Core, disuap daripada event kanonik. Tidak diperlukan untuk pilot.

## 9. Mock adapter untuk walking skeleton

`his-adapter` dibekalkan dengan profil `mock` yang menerbitkan MSG-01..08 daripada fixture dan merekodkan MSG-10..13 keluar sebagai baris `qms_visit_link` yang akan ditulisnya.

| Endpoint (profil mock sahaja) | Kesan |
|---|---|
| `POST /mock/emit/adt` `{mrn}` | Menerbitkan MSG-01 bagi pesakit kanonik |
| `POST /mock/emit/siu` `{mrn, station, at}` | Menerbitkan MSG-02 |
| `POST /mock/emit/orm` `{mrn}` | Menerbitkan MSG-04 |
| `POST /mock/emit/lab-order` `{mrn, orderId?, apptId?, tests[{code, name}], fasting, preClinic, waitForResult, priority, station?, serviceDate?}` | Menerbitkan MSG-04 dengan medan makmal (REQ-61): `preClinic` true ialah ujian darah pra-klinik yang dipesan lebih awal; false atau tiada semasa pesakit bersama doktor meletakkan makmal selepas klinik; `serviceDate` (yyyy-MM-dd) memesan bagi hari lain |
| `POST /mock/emit/lab-result` `{orderId}` | Menerbitkan MSG-09 bagi pesanan itu |
| `POST /mock/emit/rde` `{mrn, items}` | Menerbitkan MSG-06 |
| `POST /mock/emit/charge` `{mrn}` | Menerbitkan MSG-07 |
| `POST /mock/scenario/{name}` | Memain semula satu hari berskrip bagi set data kanonik |
| `GET /mock/outbound` | Menyenaraikan MSG-10..13 yang diterima, dipaparkan sebagai baris `qms_visit_link` |

Mock menggunakan envelope, routing key dan consumer yang sama seperti produksi, maka menggantikannya dengan relay outbox tidak mengubah sebarang kod dalam `qms-core`.

## 10. Spesifikasi antara muka dalaman: fakta yang perlu ditetapkan (fasa penemuan)

Item yang telah dijawab oleh tinjauan ditanda ✔.

1. ✔ Pengangkutan: `his_qms_mirth` di-poll oleh `his-adapter`; relay Mirth adalah pilihan (OQ-17).
2. ✔ Set event: §3.2; segmen Z tidak terpakai.
3. ✔ Pengecam: `patient_mrn`, `reserve_id`, `encounter_id`, `order_id`, `item_id`, `bill_master_id`; IC dalam `person_new_ic` (di-hash semasa tiba).
4. Kod stesen: petakan `resource_code` / `discipline_code` / `location_code` kepada stesen QMS bagi klinik pilot (OQ-12).
5. ✔ Bendera keutamaan: `person_is_oku`; kehamilan daripada `order_master.pregnant` atau kaunter (OQ-08).
6. ✔ Caj: titik tangkap `bill_detail` / `bill_payment` (OQ-06).
7. ✔ Keluar: `qms_visit_link` (OQ-02).
8. Volum dan pemasaan: encounter sehari di HSI; pertumbuhan outbox; polisi pembersihan (baris lebih lama daripada 30 hari dengan `txn_sts` ≠ `0`).
9. Akses pangkalan data: akaun MySQL khusus untuk adapter dengan SELECT pada view dan INSERT/UPDATE pada `qms_visit_link`, UPDATE pada `his_qms_mirth.txn_sts` (OQ-09 untuk binlog jika CDC diperlukan kelak).
10. Keluaran HIS: modul QMS (kelas pembantu, view, dua jadual, skrin) dibekalkan sebagai sebahagian daripada tag HIS melalui pipeline GitLab sedia ada; tetingkap perubahan di HSI (OQ-15).
11. Penyiapan pendispensan: sama ada isyarat "sedia" atau "telah didispens" diperlukan daripada PHIS (OQ-16).
12. Pengesahan (sign-off): ketua projek dan IT HSI, dengan senarai stesen pilot dilampirkan.
13. Isyarat keputusan makmal (Fasa 2): di mana MSG-09 ditangkap, sama ada `SPM_COLLECTED` diperlukan di sebelah "Sampel diambil" pada konsol, dan medan `order_lab_item` mana yang memberi kod dan nama ujian bagi MSG-04 (OQ-31).

## 11. Pemantauan

Setiap baris yang di-relay ialah satu IntegrationMessage ([01 §2.4](01-domain-model.md)); monitor (SCR-18) memaparkan sambungan adapter ke pangkalan data HIS, umur baris belum di-relay yang tertua, bilangan mengikut `txn_type`, bilangan panggilan API daripada skrin staf, baris gagal (`txn_sts = 9`) dengan cuba semula, dan log. Metrik: `his_outbox_pending`, `his_outbox_oldest_age_seconds`, `his_messages_total{type,status}`, `his_dlq_size`, `qms_visit_link_write_failures_total`.

---
*Keperluan diliputi: REQ-16 (pencetus), REQ-17 (pencetus), REQ-18 (sumber OKU), REQ-30, REQ-33, REQ-34, REQ-37 (peminimuman medan), REQ-61 (medan makmal MSG-04, MSG-09).*
