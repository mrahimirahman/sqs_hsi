# 05 · HIS integration

**Owns:** what the QMS exchanges with the HIS, in which form, through which component, and what happens when the HIS is unavailable. Also the canonical event contract (`MSG-nn`) that `his-adapter` speaks to `qms-core`, the HIS-side capture points, the mock adapter used by the walking skeleton, and the internal interface specification checklist.

**Revised 6 Dec 2026** after the project lead confirmed that the project team maintains the HIS (source at `C:\hsi\hiskkm`) and after a code survey of that source. Decision record: [ADR-0017](../adr/0017-in-house-his-integration.md).

## 1. Principles

1. **Adapter + anti-corruption layer.** All HIS-specific code lives in `his-adapter` and in a small, isolated QMS module inside the HIS build. `qms-core` sees only canonical events ([ADR-0004](../adr/0004-his-events-via-rabbitmq-canonical-contract.md)).
2. **Follow the HIS's own pattern.** The HIS already hands data to other systems through staging tables (`his_lis_mirth`, `spp_phis_mirth`, `his_ris_mirth`, …) written in the same JDBC transaction as the business change and polled by Mirth Connect. The QMS adds one more such table. No HL7 parsing is required on the inbound path.
3. **The QMS never writes to existing HIS tables** (INV-8). Two QMS-owned tables inside the HIS schema, written only by HIS code (outbox) or only by the adapter (visit link), are the whole footprint.
4. **Canonical model aligned to MY Core.** Internal names follow FHIR R4 resources as profiled by Malaysia's MY Core implementation guide, so a FHIR facade can be exposed later without remodelling.
5. **Idempotent and replayable.** Every outbox row is stored, deduplicated by its transaction id, applied as an upsert, and can be replayed.

## 2. What the code survey established

| Topic | Finding | Consequence |
|---|---|---|
| Stack | Maven; Java 8; Vaadin 7.6.5 (no `@Push` in use, polling via `UI.setPollInterval`); Hibernate 5.1 with XML mappings; WildFly 14; one WAR (`ROOT.war`) and one MySQL database per hospital, selected by `HOSPITAL_CODE` | `qms-client` must be Java 8 with no Spring; Vaadin screens poll the QMS ([06 §6](06-screens.md)) |
| Database | **MySQL** (`MySQLDialect`, Connector/J 5.1.43); c3p0 pool; no migration tool; schema lives in the database and `.hbm.xml` files | QMS-owned tables are created by a versioned SQL script in the HIS release; CDC (Debezium MySQL) is possible only if the DBA enables row binlog, so it stays the fallback (OQ-09) |
| Write paths | Encounters, lab orders, prescriptions and billing are written by **hand-built JDBC SQL** on the connection borrowed from the Hibernate session (`process\*Process` → `db\*DB`); appointments go through Hibernate facades | Hibernate event listeners would miss most events; capture points must be added in the process and DB classes (§3) |
| Outbox precedent | `MirthTransactionDBremote` inserts rows into `*_mirth` tables (`txn_no, txn_id, encounter_id, patient_id, order_id, item_id, txn_type, txn_code, txn_sts='0', repeatition, error_msg, created_*`) inside the same transaction; Mirth Connect polls them (ADT, ORM, APTN/APTR, PHIS) | The QMS outbox `his_qms_mirth` copies this shape and sits next to the existing inserts |
| Existing queue fields | Integer `qms_no` columns on `encounters`, `orders`, `order_med_item`, typed manually on `EncounterPagesView`; radiology `token_no`; no queue tables; no iQMS integration | Do not overload `qms_no`; add `qms_visit_link` (§4). `qms_no` may later display the QMS ticket read from the link table |
| Appointments | `app_reservations_new` (`reserve_id`, `person_id`, `resource_code`, `schedule_code`, `discipline_code`, `reserve_date`, `reserve_index`, `reserve_confirmed`, `reserve_noshow`, `reserve_cancelled`, `urgency_flag`, `encounter_id`); `app_resources` / `app_schedules` give the clinic resource and session | Appointment ↔ `reserve_id`; station mapping from `resource_code`/`discipline_code`/`location_code` (OQ-12) |
| Patient | `persons` (`person_name`, `person_birthdate`, `person_new_ic`, `person_cur_phone_mobile`, **`person_is_oku`**), `patients` (`patient_mrn`) ; pregnancy only on `order_master.pregnant` | OKU priority is automatic from the HIS; elderly from DOB; pregnant from an active order flag or set at the counter (OQ-08 answered) |
| Encounter | `encounters` (`encounter_id`, `patient_id`, `location_code`, `discipline_code`, `encounter_timestamp`, `encounter_status`, `qms_no`); `enc_seenby` (`seenby_datetime` = doctor saw the patient) | Attendance event at `insertEncounter`; door-to-doctor can be cross-checked against `enc_seenby` |
| Lab | `order_master` / `orders` / `order_lab_item` with status and payment fields; `SpecimenProcess` handles collection and receipt | Lab order event at `DoMainSubmitCreateOrderLab`; specimen collected = lab step done |
| Prescription | `order_med_item` (`status_code`, `payment_status`, `qms_no`, `arrival_timestamp`); dispensing completion appears to live in the external **PHIS** (`spp_phis_mirth` hand-off), not in the HIS | Prescription event at `DoMainSaveCreateOrderMed`; "medicine ready" stays a pharmacist action in the QMS console (REQ-23); a PHIS feed is optional (OQ-16) |
| Billing | `bill_master` / `bill_detail` / `bill_payment` with `payment_status`; written at registration and by `GenerateBilling` | Charge event at `insertBillDetail` / `GenerateBilling.DoMain`; payment event at `insertBillPayment` (OQ-06 answered) |
| Identity | CAS client 3.2.1 with a CAS 2.0 validator; only `request.getRemoteUser()` is used (= `userid.uid_userid`); roles, discipline, location and the login machine's `sessionLocation` come from the HIS session | The QMS receives the acting username and session location from `qms-client` headers; no CAS attributes are needed ([08 §2](08-security-pdpa.md)) |
| Outbound HTTP | Jersey 2.28 and Apache HttpClient 4.5 already present; an SMS gateway and Twilio are already called from the HIS | `qms-client` uses Jersey or HttpClient; the SMS path is a candidate for the QMS gateway (OQ-04) |
| UI mount points | `PatientDashboardView` card grid (`dashboardPanels`) and `PatientHeader`; worklists `TodayEncounterView`, `TodayAppointmentView`, `PharmacyOrderList`; new screens need a View class plus `ref_main_menu` and `main_menu_access` rows | See [06 §6](06-screens.md) |
| MyKad | A MyKad reader script (`readMykad.js`) and a localhost machine agent already exist for the HIS login PCs | Reuse for the kiosk (E3.8) |

## 3. Inbound: HIS → QMS through `his_qms_mirth`

### 3.1 Table (QMS-owned, in the HIS schema)

| Column | Type | Notes |
|---|---|---|
| `txn_no` | bigint auto-increment | Primary key; ordering key for the relay |
| `txn_id` | varchar(64) | Idempotency key: `<txn_type>-<source id>-<millis>` |
| `txn_type` | varchar(16) | Event kind, named with the HL7 vocabulary for continuity: `SIU_S12`, `SIU_S13`, `SIU_S15`, `ADT_A04`, `ADT_A08`, `ORM_O01`, `RDE_O11`, `DFT_P03`, `PAY_P05`, `ENC_A01` (attendance) |
| `person_id`, `patient_id`, `encounter_id`, `reserve_id`, `order_id`, `item_id`, `bill_master_id` | bigint, nullable | The HIS keys the event refers to; the relay reads the current row from the read-only view, so the outbox carries keys, not copies |
| `txn_sts` | char(1) | `0` new, `1` relayed, `9` failed (as the `*_mirth` tables) |
| `repeatition` | int | Relay attempts |
| `error_msg` | varchar(500) | Last relay error |
| `created_by`, `created_date` | varchar, datetime | Set by the HIS |
| `relayed_date` | datetime | Set by the relay |

### 3.2 Capture points (HIS code changes, all inside the existing transaction)

| Event (`txn_type`) | Where to insert | Canonical event |
|---|---|---|
| `ADT_A04` / `ADT_A08` patient registered or updated | Person and patient save paths (registration views → `PatientEncounterDB`, person facades) | MSG-01 |
| `SIU_S12` / `SIU_S13` / `SIU_S15` appointment created, rescheduled, cancelled | `AppReservationsFacade.saveAppointment`, `rescheduleAppointment`, `nextAppointment`, `cancelReservations`, `deleteReservations`; `ReservationProcess.insertNewAppointment`; `PatientEncounterDB.insertAppReservations` (next to the existing `APTN`/`APTR` mirth rows) | MSG-02 / MSG-03 |
| `ENC_A01` attendance (encounter opened) | `PatientEncounterProcess.insertOP*`, `insertED`, `insertSC*` and siblings, immediately after `insertEncounter` returns the `encounter_id` (same place as `insertHisLis` / `insertECGADT`) | MSG-02 (status CHECKED_IN at the HIS) and used to reconcile walk-ins (EC-02) |
| `ORM_O01` lab order placed or cancelled | `CreateLabOrderProcessRemote.DoMainSubmitCreateOrderLab` next to the `ORM_LAB` mirth insert; cancellation paths | MSG-04 / MSG-05 |
| `SPM_COLLECTED` specimen collected (optional, Phase 2) | `SpecimenProcess` collection and receipt | lab step done signal; today the lab console's "Sampel diambil" (API-S28) records the collection instead (OQ-31) |
| `ORU_R01` lab result ready (Phase 2, REQ-61) | To be established (OQ-31): the result verification path in the HIS, or the LIS return read from `his_lis_mirth` | MSG-09 |
| `RDE_O11` prescription issued, modified, cancelled | `CreateOrderMedProcessRemote.DoMainSaveCreateOrderMed`, `DoUpdateModifyActiveorder`, `DoUpdateDrugCancellation` | MSG-06 |
| `DFT_P03` charge posted | `BillDetailDB.insertBillDetail`, `GenerateBilling.DoMain`, `PatientEncounterProcess.insertGetBillMaster` | MSG-07 |
| `PAY_P05` payment received | `BillPaymentDB.insertBillPayment`, `PatientEncounterDB.insertBillPaymentWithReceipt` | MSG-08 variant: billing step may be skipped when already paid |

One helper, `QmsOutboxDB.insert(conn, txnType, keys...)`, placed in the HIS backend module next to `MirthTransactionDBremote`, is the only new code each capture point calls. Duplicate "Remote" variants of process classes are instrumented in whichever variant is live (survey risk list).

### 3.3 Relay

`his-adapter` polls `his_qms_mirth` where `txn_sts = '0'` every 5 s (configurable), reads the referenced rows through **read-only views** (`v_qms_person`, `v_qms_appointment`, `v_qms_encounter`, `v_qms_order`, `v_qms_med_item`, `v_qms_bill`) that expose only the fields in §5, builds the canonical event, publishes it, and marks the row `1`. Failures increment `repeatition`, store `error_msg`, and after three attempts set `9` and raise a monitor alert; the admin can retry from SCR-18.

A Mirth Connect channel could do the same relay if operations prefer it (OQ-17); the table shape makes either choice possible without HIS changes.

## 4. Outbound: QMS → HIS through `qms_visit_link`

| Column | Type | Notes |
|---|---|---|
| `encounter_id` | bigint | Primary key with `station_code`; null until the HIS encounter exists |
| `reserve_id` | bigint, nullable | Appointment the row relates to |
| `qms_visit_id` | char(36) | QMS Visit UUID |
| `ticket_no` | varchar(8) | e.g. `A1024` |
| `station_code` | varchar(16) | QMS station id |
| `checked_in_at`, `called_at`, `serve_start_at`, `serve_end_at`, `completed_at` | datetime | Timestamps from MSG-10..12 |
| `service_point` | varchar(32) | Room or counter label |
| `confirmed_at`, `reschedule_requested_at` | datetime | From REQ-02 actions, for `TodayAppointmentView` |
| `updated_at` | datetime | |

`his-adapter` upserts this table from MSG-10..13 with a database account limited to it. HIS screens read it to show the ticket next to the encounter (replacing the manual `qms_no` entry on `EncounterPagesView` and `TodayEncounterView`). HL7 SIU^S14 is not produced unless another system needs it later.

## 5. Canonical event contract (RabbitMQ)

Exchange `his.events` (topic) for inbound, `qms.events` for outbound. Routing key = event name. Messages are JSON with this envelope:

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

| Id | Routing key | Payload (key fields) | HIS source |
|---|---|---|---|
| MSG-01 | `his.patient.upserted` | `mrn, ic_hash, name, dob, sex, phone, flags[]` (OKU from `person_is_oku`) | `v_qms_person` |
| MSG-02 | `his.appointment.upserted` | `his_appt_id (reserve_id), mrn, station_his_code, scheduled_at, slot_index, status, urgency, encounter_id?` | `v_qms_appointment` |
| MSG-03 | `his.appointment.cancelled` | `his_appt_id, reason` | |
| MSG-04 | `his.lab.ordered` | `his_order_id, mrn, encounter_id, station_his_code, ordered_at`; since 11 Dec 2026 (REQ-61, migration V16) also `tests[{code, name}]` (plain codes accepted; names only, never results), `fasting`, `pre_clinic` (true = ordered in advance, lab before the clinic; false = after; absent = not stated), `wait_for_result` (default = `pre_clinic`), `priority` (ROUTINE, URGENT; STAT counts as URGENT), `his_appt_id`, `service_date` (an order for another day) | `v_qms_order`, `order_lab_item` |
| MSG-05 | `his.lab.cancelled` | `his_order_id` | |
| MSG-06 | `his.prescription.issued` | `his_order_id, mrn, encounter_id, items_count, issued_at, clinic_his_code, pregnant_flag` | `v_qms_med_item` |
| MSG-07 | `his.charge.posted` | `bill_master_id, mrn, encounter_id, posted_at, payment_status` | `v_qms_bill` |
| MSG-08 | `his.charge.settled` | `bill_master_id, paid_at` | |
| MSG-09 | `his.lab.result_ready` | `his_order_id, result_ready_at?`; only that the result is available, never a value (REQ-61, built 11 Dec 2026: sets `LabOrder.result_ready_at` and releases a clinic that waits for it, [03 §4](03-journey-rules.md)) | result verification path, OQ-31 |
| MSG-10 | `qms.visit.checked_in` | `visit_id, ticket, mrn, his_appt_ids[], encounter_id?, checked_in_at, channel` | → `qms_visit_link` |
| MSG-11 | `qms.visit.step_completed` | `visit_id, station_code, called_at, serve_start, serve_end, service_point` | → `qms_visit_link` |
| MSG-12 | `qms.visit.completed` | `visit_id, completed_at, total_min` | → `qms_visit_link` |
| MSG-13 | `qms.appointment.confirmed` | `his_appt_id, confirmed_at` or `reschedule_requested_at` | → `qms_visit_link` |

Rules: consumers are idempotent on `id`; `qms-core` applies MSG-01..08 as upserts keyed by the HIS ids and ignores events older than the stored `occurred_at` for the same key (EC-05); payloads never contain diagnoses, drug names, free text or charge amounts.

## 6. Deduplication, ordering and outages

- **Dedupe** on `txn_id`; a duplicate is stored as duplicate and acknowledged without effect.
- **Out-of-order** events for the same appointment: apply by `created_date`; a superseded event is logged, not applied.
- **HIS down or outbox stalled** (EC-04): queues keep running on data already received; outbound rows accumulate in the QMS outbox and are written to `qms_visit_link` when the database returns; the monitor shows the age of the oldest unrelayed row; staff add stations manually (API-S13) for patients whose orders did not arrive.
- **Adapter down**: outbox rows wait in `his_qms_mirth` (status `0`) with no loss; RabbitMQ retains published events.
- **HIS release without the QMS module** (rollback of a HIS version): no rows are produced; the QMS raises the "HIS silent" alert (NFR-13).

## 7. Fallback: change data capture

If a capture point cannot be instrumented (for example a write path only found in production), Debezium MySQL can tail the binlog of `encounters`, `app_reservations_new`, `orders`, `order_med_item`, `bill_detail` and `bill_payment`, translating row changes into the same MSG-01..08. It needs `binlog_format=ROW`, a replication user and binlog retention of at least 24 h (OQ-09). Polling the read-only views every 30 s on `updated_at`-like columns is the last resort.

## 8. FHIR facade (later phase)

A HAPI FHIR R4 server inside `his-adapter` exposes read-only Patient, Appointment, ServiceRequest and MedicationRequest resources profiled to MY Core, fed from the canonical events. Not needed for the pilot.

## 9. Mock adapter for the walking skeleton

`his-adapter` ships with a `mock` profile that publishes MSG-01..08 from fixtures and records outbound MSG-10..13 as the `qms_visit_link` rows it would write.

| Endpoint (mock profile only) | Effect |
|---|---|
| `POST /mock/emit/adt` `{mrn}` | Publishes MSG-01 for a canonical patient |
| `POST /mock/emit/siu` `{mrn, station, at}` | Publishes MSG-02 |
| `POST /mock/emit/orm` `{mrn}` | Publishes MSG-04 |
| `POST /mock/emit/lab-order` `{mrn, orderId?, apptId?, tests[{code, name}], fasting, preClinic, waitForResult, priority, station?, serviceDate?}` | Publishes MSG-04 with the lab fields (REQ-61): `preClinic` true is a pre-clinic blood test ordered in advance; false or absent while the patient is with the doctor puts the lab after the clinic; `serviceDate` (yyyy-MM-dd) orders for another day |
| `POST /mock/emit/lab-result` `{orderId}` | Publishes MSG-09 for that order |
| `POST /mock/emit/rde` `{mrn, items}` | Publishes MSG-06 |
| `POST /mock/emit/charge` `{mrn}` | Publishes MSG-07 |
| `POST /mock/scenario/{name}` | Replays a scripted day for the canonical dataset |
| `GET /mock/outbound` | Lists MSG-10..13 received, rendered as `qms_visit_link` rows |

The mock uses the same envelope, routing keys and consumers as production, so swapping in the outbox relay changes no code in `qms-core`.

## 10. Internal interface specification: facts to establish (discovery)

Items answered by the survey are marked ✔.

1. ✔ Transport: `his_qms_mirth` polled by `his-adapter`; Mirth relay optional (OQ-17).
2. ✔ Event set: §3.2; Z-segments not applicable.
3. ✔ Identifiers: `patient_mrn`, `reserve_id`, `encounter_id`, `order_id`, `item_id`, `bill_master_id`; IC in `person_new_ic` (hashed on arrival).
4. Station codes: map `resource_code` / `discipline_code` / `location_code` to QMS stations for the pilot clinics (OQ-12).
5. ✔ Priority flags: `person_is_oku`; pregnancy from `order_master.pregnant` or counter (OQ-08).
6. ✔ Charges: `bill_detail` / `bill_payment` capture points (OQ-06).
7. ✔ Outbound: `qms_visit_link` (OQ-02).
8. Volumes and timing: encounters per day at HSI; outbox growth; purge policy (rows older than 30 days with `txn_sts` ≠ `0`).
9. Database access: dedicated MySQL account for the adapter with SELECT on the views and INSERT/UPDATE on `qms_visit_link`, UPDATE on `his_qms_mirth.txn_sts` (OQ-09 for binlog if CDC is ever needed).
10. HIS release: the QMS module (helper class, views, two tables, screens) ships as part of a HIS tag through the existing GitLab pipeline; change window at HSI (OQ-15).
11. Dispensing completion: whether a "ready" or "dispensed" signal is needed from PHIS (OQ-16).
12. Sign-off: project lead and HSI IT, with the pilot station list attached.
13. Lab result signal (Phase 2): where MSG-09 is captured, whether `SPM_COLLECTED` is needed next to the console's "Sampel diambil", and which `order_lab_item` fields give the test codes and names for MSG-04 (OQ-31).

## 11. Monitoring

Every relayed row is an IntegrationMessage ([01 §2.4](01-domain-model.md)); the monitor (SCR-18) shows adapter connection to the HIS database, age of the oldest unrelayed row, counts per `txn_type`, API call counts from the staff screens, failed rows (`txn_sts = 9`) with retry, and a log. Metrics: `his_outbox_pending`, `his_outbox_oldest_age_seconds`, `his_messages_total{type,status}`, `his_dlq_size`, `qms_visit_link_write_failures_total`.

---
*Requirements covered: REQ-16 (trigger), REQ-17 (trigger), REQ-18 (OKU source), REQ-30, REQ-33, REQ-34, REQ-37 (field minimisation), REQ-61 (MSG-04 lab fields, MSG-09).*
