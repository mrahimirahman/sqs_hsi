# Pelan 05 · Backlog

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Tujuan:** epik dan cerita yang diterbitkan daripada daftar keperluan, ditag mengikut inkremen penghantaran (Skeleton, Pilot, Later) dan disaizkan secara kasar (S ≤ 2 hari, M ≤ 5 hari, L ≤ 10 hari bagi seorang pembangun). ID cerita adalah tetap; anggaran diperhalusi semasa grooming. ID keperluan dipautkan ke [spec/00 §5](../spec/00-overview.md); ID ujian ke [plan/01](01-walking-skeleton.md). Dikemas kini 6 Dis 2026 bagi HIS dalaman, tiada migrasi iQMS dan pengehosan yang ditangguhkan.

## E1 · Platform dan scaffold

| Cerita | REQ / NFR | Tag | Saiz |
|---|---|---|---|
| E1.1 Parent Maven, modul, toolchain; workspace Nx; Compose; skeleton CI (T-01) | NFR-17, NFR-19 | Skeleton | M |
| E1.2 Skeleton Modulith, Flyway V1, seed (T-02) | REQ-28 | Skeleton | M |
| E1.3 Kontrak OpenAPI dan klien terjana (Angular, Java 8) | REQ-35 | Skeleton | M |
| E1.4 Baseline OpenTelemetry, Prometheus, Grafana (T-14) | NFR-12 | Skeleton | S |
| E1.5 Persekitaran dev dan UAT di infrastruktur projek; job deploy | NFR-01 | Pilot | M |
| E1.6 Persekitaran produksi mengikut OQ-14 (MyGovCloud atau pelayan HSI), backup, latihan restore, amaran | NFR-07, NFR-13 | Pilot | L |

## E2 · Integrasi HIS

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E2.1 Skema event kanonik MSG-01..13 dan ujian kontrak | REQ-33 | Skeleton | M |
| E2.2 Adapter mock dengan fixture dan main semula senario (T-03) | REQ-33 | Skeleton | M |
| E2.3 MSG-10..12 arah keluar daripada outbox; mock memaparkan payload arah keluar (T-12) | REQ-34 | Skeleton | S |
| E2.4 Kod HIS: jadual `his_qms_mirth`, kelas pembantu `QmsOutboxDB`, view baca sahaja `v_qms_*`, skrip release SQL; titik tangkapan dalam `AppReservationsFacade`, `ReservationProcess`, `PatientEncounterProcess` / `PatientEncounterDB`, `CreateLabOrderProcessRemote`, `CreateOrderMedProcessRemote`, `BillDetailDB`, `BillPaymentDB`, `GenerateBilling` ([05 §3](../spec/05-his-integration.md), [ADR-0017](../../adr/0017-in-house-his-integration.md)) | REQ-33, REQ-17 | Pilot | L |
| E2.5 Adapter: poller outbox, bacaan view, nyahduplikasi pada `txn_id`, penyusunan, terbit MSG-01..08, tanda telah disalurkan, cuba semula dan pengendalian `txn_sts = 9` | REQ-33 | Pilot | M |
| E2.6 Arah keluar: jadual `qms_visit_link` dalam skema HIS di-upsert daripada MSG-10..13; skrin HIS memaparkan nombor giliran menggantikan `qms_no` manual | REQ-34 | Pilot | M |
| E2.7 Fallback: Debezium MySQL pada jadual utama (hanya jika sesuatu titik tangkapan tidak dapat diinstrumen; memerlukan binlog baris, OQ-09) | REQ-33 | Pilot (bersyarat) | L |
| E2.8 API dan metrik monitor integrasi (API-A07..A09) | REQ-30 | Pilot | M |
| E2.9 Laluan HL7 v2 (Camel) untuk sistem lain; facade FHIR (MY Core) | — | Later | L |

## E3 · Lawatan dan check-in

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E3.1 Model Lawatan, temujanji dan pesakit; penguatkuasaan INV-1 (T-04) | REQ-01 | Skeleton | M |
| E3.2 Check-in kiosk melalui MRN atau QR (API-D01, API-D02) | REQ-03 | Skeleton | M |
| E3.3 Pengagihan nombor giliran (TicketSequence, skop FACILITY) | REQ-19 | Skeleton | S |
| E3.4 Token pesakit: pengeluaran, skop, luput, pembatalan (T-08) | REQ-13 | Skeleton | S |
| E3.5 Check-in kaunter dan walk-in (API-S11) | REQ-04 | Pilot; **dibina 11 Dis 2026** (API-S11, S12; skrin staff-web SCR-12 masih terbuka) | M |
| E3.6 Tetingkap daftar masuk, kemasukan awal (API-S14), EC-14 | REQ-05 | Pilot; **dibina 11 Dis 2026** (API-S14) | S |
| E3.7 Carian self check-in dengan kawalan (API-P01, API-P02) | REQ-05 | Pilot | M |
| E3.8 Integrasi agen pembaca MyKad pada kiosk | REQ-03 | Pilot | L |
| E3.9 Hantar SMS pautan dari kiosk dan kaunter (API-D03, API-S15) | REQ-03, REQ-04 | Pilot | S |
| E3.10 Siri tiket bagi setiap lokasi pengeluaran: skema, seed HSI A/B/C, peraturan pemilihan, REDIRECT, penapis siri titik servis, slip dan TV mengikut siri, tab admin ([ADR-0018](../../adr/0018-ticket-series-per-issuing-location.md)). **Dibina 8 Dis 2026** (migrasi V3, API-A16..A19, skrin tetapan dalam staff-web) | REQ-38, REQ-19 | Pilot | L |
| E3.11 Kategori keutamaan PENSIONER dan BLOOD_DONOR, peraturan kewarganegaraan bagi ELDERLY, pembuangan kategori yang tidak dapat dibuktikan di kaunter (EC-23). **Dibina 8–9 Dis 2026**, termasuk tindakan di kaunter (API-S21) | REQ-18 | Pilot | M |

## E4 · Journey engine

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E4.1 Model peraturan, DEPENDENCY dan LAST, kemajuan langkah (T-05) | REQ-15, REQ-16 | Skeleton | M |
| E4.2 CONDITIONAL (bil) dan LOAD_BALANCE | REQ-15, REQ-17 | Pilot | M |
| E4.3 Staf menambah stesen, pindah, override kebergantungan (EC-03, EC-08) | REQ-21, REQ-22 | Pilot; **tambah stesen dan pindah dibina 11 Dis 2026** (API-S13, API-S09); override kebergantungan masih terbuka | M |
| E4.4 Pengendalian pembatalan dan penjadualan semula temujanji dalam perjalanan | REQ-15 | Pilot | S |
| E4.5 Sapuan akhir hari (EC-10) | REQ-01 | Pilot; **dibina 11 Dis 2026** (`JourneyEngine.endOfDayTick`, setiap 10 minit, waktu tutup terakhir + 1 jam) | S |

## E5 · Giliran dan arahan staf

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E5.1 Penyusunan berwajaran, kelayakan, projeksi Redis (T-07) | REQ-18 | Skeleton | M |
| E5.2 call-next, recall, skip, no-show, serve-start, serve-complete dengan audit (T-07) | REQ-20, REQ-21 | Skeleton | M |
| E5.3 Tahan dan lepas virtual queue dengan histerisis | REQ-08 | Pilot; **dibina 11 Dis 2026** (API-P05, `rebalanceHold`, sapuan 60 saat); butang kehadiran penjejak masih terbuka (E7.7) | M |
| E5.4 Anggaran masa menunggu (EWMA) | REQ-07 | Skeleton (ringkas), Pilot (ditala) | S |
| E5.5 Tanda sebagai segera, panggilan luar urutan dengan sebab (EC-19) | REQ-18 | Pilot; **tanda segera dibina 11 Dis 2026** (API-S10); panggilan luar urutan masih terbuka | S |
| E5.6 Aliran buka, jeda, tutup stesen (EC-07) | REQ-28 | Pilot | M |

## E6 · Kemas kini langsung dan paparan

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E6.1 Outbox dan relay; endpoint SSE dengan main semula dan heartbeat (T-06) | REQ-07, REQ-25 | Skeleton | L |
| E6.2 Aplikasi paparan TV dengan fallback polling (T-10) | REQ-25 | Skeleton | M |
| E6.3 Aplikasi paparan pintu (T-10) | REQ-26 | Skeleton | S |
| E6.4 Pengumuman audio: pustaka klip, empat bahasa, cache edge | REQ-25, REQ-14 | Pilot | L |
| E6.5 Relay edge node dan kelakuan semasa gangguan (jika produksi berada di luar tapak) | REQ-27 | Pilot (bersyarat) | L |
| E6.6 Daftar peranti, kunci, heartbeat (API-A06, API-D09) | REQ-27 | Pilot; **dibina 11 Dis 2026** (CRUD daftar dengan kunci sekali-tunjuk dan putaran, heartbeat setiap 60 saat daripada aplikasi kiosk, TV dan pintu, bendera dalam talian; tab tetapan masih terbuka) | M |

## E7 · PWA pesakit

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E7.1 Halaman tracker melalui SSE, BM dan EN (T-09) | REQ-07 | Skeleton | M |
| E7.2 Skrin dipanggil dan selesai (SCR-05, SCR-06) dengan maklum balas | REQ-09, REQ-10 | Skeleton (dipanggil), Pilot (selesai) | M |
| E7.3 Halaman pendaratan peringatan dengan sahkan dan jadual semula (SCR-03) | REQ-02 | Pilot | M |
| E7.4 Temujanji saya (SCR-09) | REQ-06 | Pilot | M |
| E7.5 UI self check-in dengan QR kamera dan padanan bertopeng (SCR-10) | REQ-05 | Pilot | M |
| E7.6 Cari nombor giliran saya dan pulihkan (SCR-07) | REQ-11 | Pilot | S |
| E7.7 Kehadiran (Saya di sini / tunggu di tempat lain), sedang menuju | REQ-08, REQ-09 | Pilot | S |
| E7.8 Gesaan pemasangan PWA, UI langganan Web Push | REQ-36 | Pilot; **sepanduk pasang, bar versi baharu dan bar luar talian dibina 11 Dis 2026** untuk kesemua lima aplikasi (PwaService dikongsi dalam libs/ui; setiap aplikasi kini mempunyai service worker dan manifest); UI Web Push masih terbuka | M |
| E7.9 Terjemahan Mandarin dan Tamil; audit kebolehcapaian | REQ-14, NFR-14 | Pilot | M |
| E7.10 Direktori fasiliti (SCR-08) | REQ-12 | Later | S |

## E8 · Kiosk

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E8.1 Aplikasi kiosk: aluan, bahasa, kemasukan MRN/QR, skrin nombor giliran (SCR-01, SCR-02) | REQ-03, REQ-14 | Skeleton | M |
| E8.2 Cetak nombor giliran (ESC/POS) dan mod kaunter luar talian (NFR-08, EC-20) | REQ-03, REQ-27 | Pilot | M |
| E8.3 Isyarat butang bantuan ke kaunter | REQ-03 | Pilot | S |

## E9 · Skrin staf (HIS, dibina oleh pasukan projek)

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E9.1 staff-web sementara: panel klinik dan konsol farmasi (T-11) | REQ-21, REQ-23 | Skeleton; rangka responsif (bar tab bawah, baris kad) dan pintasan papan kekunci ditambah 11 Dis 2026 | L |
| E9.2 Pustaka Java 8 `qms-client`; skeleton modul QMS di dalam binaan HIS dengan satu view contoh | REQ-35, NFR-17 | Skeleton (sampel), Pilot | M |
| E9.3 Panel panggilan Vaadin 7 di dalam rekod pesakit HIS (SCR-11) | REQ-21 | Pilot | L |
| E9.4 Konsol kaunter Vaadin 7 (SCR-12) | REQ-22 | Pilot | L |
| E9.5 Konsol farmasi Vaadin 7 (SCR-13) | REQ-23 | Pilot | L |
| E9.6 Dashboard, laporan, monitor Vaadin 7 (SCR-16..18); peraturan dan notifikasi dipindahkan ke `staff-web` QMS ([ADR-0020](../../adr/0020-admin-settings-in-qms-web.md)) | REQ-30..REQ-32 | Pilot | M |
| E9.7 Pembungkusan release HIS, feature flag, proses tetingkap perubahan (OQ-15) | — | Pilot | S |
| E9.8 Bekukan view operasi staff-web (klinik, kaunter, farmasi); tetapan kekal ([ADR-0020](../../adr/0020-admin-settings-in-qms-web.md)) | — | Akhir Pilot | S |
| E9.9 Log masuk CAS `staff-web` (API-S19) menggantikan log masuk dev di luar `dev`; `/settings` untuk ADMIN sahaja; pautan dari menu HIS | REQ-28, REQ-29 | Pilot | S |

## E10 · Farmasi

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E10.1 Peringkat farmasi dan kelayakan; giliran automatik RDE (T-12) | REQ-16, REQ-23 | Skeleton | M |
| E10.2 Penugasan kaunter, metrik TAT, penggabungan EC-12 | REQ-23 | Pilot | M |

## E11 · Notifikasi

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E11.1 Worker yang menggunakan event; penyedia pengelogan (T-13) | REQ-36 | Skeleton | S |
| E11.2 Penyedia Web Push (VAPID) dan storan langganan | REQ-36 | **Dibina 11 Dis 2026** (API-P07, `PushProvider` worker, API integrasi I02/I03, log penghantaran); cubaan semula masih terbuka | M |
| E11.3 Penyedia SMS bagi gateway yang dipilih; fallback selepas `SMS_FALLBACK_SEC` | REQ-36 | Pilot | M |
| E11.4 Peringatan 3 hari dan 1 hari; jadual; waktu senyap | REQ-02 | Pilot | M |
| E11.5 Templat bagi setiap bahasa dengan semakan panjang (API-A05) | REQ-29 | Pilot | S |
| E11.6 Metrik kos dan penghantaran; suapan laporan | REQ-32 | Pilot | S |

## E12 · Admin dan konfigurasi

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E12.1 API admin: fasiliti, stesen, titik servis, peraturan, kategori, peranti (API-A01..A06) | REQ-28 | Pilot | L |
| E12.2 Eksport konfigurasi untuk pemulihan bencana | NFR-07 | Pilot | S |
| E12.3 API pertanyaan audit (API-A15) | REQ-24 | Pilot | S |
| E12.4 Tetapan `staff-web`: stesen dan peraturan (SCR-19), notifikasi dan keutamaan (SCR-20); tab siri dibina 8 Dis 2026 | REQ-28, REQ-29 | Pilot | M |

## E13 · KPI dan laporan

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E13.1 Ringkasan KPI daripada CallEvent (API-A10, T-14) | REQ-31 | Skeleton | M |
| E13.2 Metrik stesen, peta haba, amaran (API-A11, API-A12) | REQ-31 | Pilot | M |
| E13.3 Penjanaan dan pengekalan KpiSnapshot | REQ-31, NFR-20 | Pilot | M |
| E13.4 Enam laporan dengan PDF dan Excel; e-mel berjadual (API-A13, API-A14) | REQ-32 | Pilot | L |
| E13.5 *Ditarik balik 6 Dis 2026:* import baseline iQMS dan laporan perbandingan; digantikan dengan perbandingan tempoh di dalam E13.4 | — | — | — |

## E14 · Keselamatan dan identiti

| Cerita | REQ | Tag | Saiz |
|---|---|---|---|
| E14.1 Log masuk dev, JWT, pengawal peranan dan stesen, penapis kunci peranti (T-08) | REQ-24 | Skeleton | M |
| E14.2 Pertukaran CAS 3.6 (API-S19); audit pengguna bertindak daripada qms-client | REQ-24, REQ-35 | Pilot | M |
| E14.3 Had kadar, pembilang percubaan carian, semakan geofence | REQ-05, REQ-11 | Pilot | M |
| E14.4 Penyulitan dalam simpanan bagi `*_enc`, hashing IC dengan salt, penapis pembersihan log dan ujian | REQ-37 | Skeleton (hash, scrub), Pilot | M |
| E14.5 Job pengekalan: pseudonimkan selepas 90 hari; sapuan token | REQ-37 | Pilot | M |
| E14.6 Semakan keselamatan, senarai semak ASVS, gate Trivy dan Sonar | NFR-21 | Pilot | M |

## E15 · Peralihan dan perubahan

| Cerita | MG | Tag | Saiz |
|---|---|---|---|
| E15.1 Inventori klinik dan perkakasan, pelan peranti (MG-01, MG-03) | — | Pilot (discovery) | S |
| E15.2 Ubah hala bagi kod QR lama jika masih dalam edaran (MG-04) | — | Pilot (pilihan) | S |
| E15.3 Bahan latihan, papan tanda, panduan super-user (MG-07) | — | Pilot | M |
| E15.4 Raptai rollback dan RB-08 (MG-06) | — | Pilot | S |
| E15.5 Pelan pematian (MG-08) | — | Akhir Pilot | S |

## E16 · Operasi

| Cerita | NFR | Tag | Saiz |
|---|---|---|---|
| E16.1 Runbook RB-01..RB-08 | NFR-22 | Pilot | M |
| E16.2 Synthetic check dari dalam dan luar hospital | NFR-01 | Pilot | S |
| E16.3 Load test dengan senario kanonik ×N; chaos test bagi mod terhad | NFR-05, NFR-08..11 | Pilot | M |
| E16.4 Jadual bertugas hypercare dan templat semakan KPI harian | NFR-22 | Pilot | S |

## Potongan skeleton (untuk perancangan)

Cerita yang ditag Skeleton: E1.1–E1.4, E2.1–E2.3, E3.1–E3.4, E4.1, E5.1, E5.2, E5.4, E6.1–E6.3, E7.1, E7.2 (dipanggil), E8.1, E9.1, E9.2 (sampel), E10.1, E11.1, E11.2 (pilihan), E13.1, E14.1, E14.4 (hash, scrub). Setiap satunya dipetakan satu dengan satu kepada empat belas langkah dalam [plan/01](01-walking-skeleton.md).
