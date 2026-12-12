# Pelan 02 · Pelan hala tuju pilot 24 minggu

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Tujuan:** fasa, pencapaian, workstream, kebergantungan, peruntukan usaha dan risiko bagi pilot di Hospital Sultan Ismail. Minggu 1 bermula selepas kelulusan HOD IT; sasarannya ialah dua minggu selepas kelulusan. Angka adalah anggaran yang akan disahkan selepas discovery dan terhadap helaian man-day setelah dieksport ([source/README.md](../../source/README.md)).

> **6 Dis 2026:** pasukan projek ialah vendor HIS yang memegang kod sumber, tiada migrasi data iQMS, dan pengehosan produksi diputuskan kemudian. Discovery tidak lagi mengandungi rundingan vendor dan boleh dipendekkan; rangka 24 minggu dikekalkan sehingga anggaran disemak semula.

## 1. Fasa

| Fasa | Minggu | Matlamat | Kriteria keluar |
|---|---|---|---|
| Pra-projek | Dis 2026 | Reka bentuk, prototaip, cadangan, spesifikasi (repositori ini), tinjauan kod HIS | Kelulusan HOD IT terhadap skop dan tiga keputusan |
| A · Discovery & spek integrasi | 1–6 | Senarai stesen pilot dan kod HIS, sasaran KPI, inventori hardware (MG-01, MG-03), spesifikasi antara muka HIS dalaman daripada tinjauan kod, persekitaran dev dan UAT di infrastruktur projek | Spek integrasi disahkan; backlog di-groom; persekitaran tersedia |
| B · Binaan | 7–16 | Walking skeleton (minggu 7–10), kemudian ciri pilot; skrin Vaadin 7 dan outbox dalam HIS; aplikasi pesakit; notifikasi | Ciri lengkap terhadap tag *Pilot*; ujian dalaman lulus |
| C · Integrasi & UAT | 15–18 | Binaan HIS dengan outbox dan skrin dalam instance ujian HIS; UAT dengan staf klinik dan farmasi; load test dan chaos test; pengehosan produksi dipilih (OQ-14) | UAT ditandatangani; sasaran NFR dicapai dalam UAT |
| D · Deployment & go-live | 19–20 | Persekitaran produksi, keluaran HIS di HSI, latihan akhir, go-live klinik demi klinik (MG-06) | Semua klinik pilot menggunakan QMS; rollback diraptai |
| E · Pilot beroperasi & hypercare | 21–24 | Sokongan di tapak, semakan KPI harian, pembaikan defek, penalaan pemberat dan ambang | Stabil empat minggu; laporan KPI; keputusan go untuk Fasa 2 (makmal) |

Fasa seterusnya: Fasa 2 Makmal (≈10 minggu), Fasa 3 seluruh hospital (≈16 minggu), migrasi k3s ([ADR-0015](../../adr/0015-compose-first-k3s-later.md)). Hirisan pertama giliran makmal (REQ-61, [plan/05](05-backlog.md) E18) dibina pada 11 Dis 2026 terhadap HIS mock, lebih awal daripada Fasa 2; fasa itu mengekalkan titik tangkap HIS (OQ-31), TAT makmal dan jurang EC-50..EC-53.

## 2. Pencapaian

| # | Pencapaian | Minggu | Bukti |
|---|---|---|---|
| M1 | Reka bentuk penyelesaian dan 20 skrin prototaip | selesai, 4–6 Dis 2026 | Artifak |
| M2 | Cadangan kepada HOD IT | selesai, 5 Dis 2026 | Dek |
| M3 | Spek dan pelan pembangun (Bahasa Inggeris) | Dis 2026 | Repositori ini |
| M4 | Kelulusan HOD IT; tarikh minggu 1 ditetapkan | gate | Rekod keputusan |
| M5 | Spek integrasi disahkan; laporan discovery | 6 | Spek antara muka, inventori MG-01 |
| M6 | Demo walking skeleton | 10 | Skrip demo [plan/01](01-walking-skeleton.md) |
| M7 | Integrasi dan UAT lulus | 18 | Pengesahan UAT |
| M8 | Go-live klinik pertama | 20 | Senarai semak go-live |
| M9 | Pilot stabil | 24 | Laporan KPI, penutupan hypercare |

## 3. Workstream mengikut fasa

| Workstream | A · Discovery (1–6) | B · Binaan (7–16) | C · Integrasi & UAT (15–18) | D · Go-live (19–20) | E · Hypercare (21–24) |
|---|---|---|---|---|---|
| Backend (qms-core, worker) | Sahkan peraturan dan pemalar dengan operasi klinik; muktamadkan OpenAPI | Skeleton T-01..T-14; kemudian aliran kaunter, pemindahan, tanda segera (mark-urgent), API admin, laporan, KPI, notifikasi | Ujian prestasi dan chaos test; pembaikan | Konfigurasi produksi | Penalaan pemberat, ambang; defek |
| Aplikasi pesakit (Angular) | Inventori peranti (OQ-13); semakan bahasa | Kiosk, tracker, TV, pintu; kemudian peringatan, selesai, find-my-ticket, temujanji saya, check-in kendiri; BM dan EN sahaja | Ujian makmal peranti; audit kebolehcapaian | Poster dan QR (MG-04 jika perlu) | Pembaikan daripada maklum balas lapangan |
| Binaan HIS (Vaadin 7, outbox) | Tinjauan kod; spek antara muka; reka bentuk `qms-client`; instance ujian HIS | Penulisan outbox pada titik tangkapan; panel panggilan, konsol kaunter, konsol farmasi, dashboard, 4 skrin admin | Binaan HIS dalam instance ujian; UAT staf | Keluaran HIS di HSI (OQ-15) | Sokongan super-user; hotfix |
| Integrasi (his-adapter) | Spek antara muka; reka bentuk penjejakan outbox; keputusan fallback (OQ-09) | Relay outbox; jadual rujukan aliran keluar; pemantau | Hujung ke hujung dengan instance ujian HIS; latihan DLQ | Pertukaran ke produksi | Pemantauan |
| Platform dan keselamatan | Dev dan UAT di infrastruktur projek; atribut CAS; stor rahsia | Gate CI; sandaran | Semakan keselamatan; load test; latihan pemulihan (restore); keputusan pengehosan (OQ-14) | Pembinaan persekitaran produksi; semakan kesiapsiagaan | Giliran bertugas (on-call) |
| Peralihan (MG) | Inventori MG-01; hardware MG-03 | Bahan latihan; papan tanda | Latihan staf (MG-07); raptai rollback | Go-live (MG-06) | Persediaan MG-08 |
| Pengurusan dan QA | Penubuhan tadbir urus; log risiko; strategi ujian | Demo mingguan; grooming backlog | Pengurusan UAT; triaj defek | Go/no-go bagi setiap klinik | Pelaporan KPI; pengajaran (lessons learned) |

## 4. Peruntukan usaha (pemegang tempat sehingga helaian diselaraskan)

Anggaran cadangan **396 man-day**, akan disemak semula: item yang bergantung kepada vendor digugurkan, kerja binaan HIS beralih ke dalaman (telah dikira dalam dek sebagai "skrin staf Vaadin 7 dalam HIS"), dan aktiviti migrasi iQMS dibuang. Pecahan yang dicadangkan mengikut fasa sehingga itu:

| Fasa | Man-day | Bahagian |
|---|---|---|
| A · Discovery & spek integrasi | 30 | 8 % |
| B · Binaan | 230 | 61 % |
| C · Integrasi & UAT | 60 | 16 % |
| D · Deployment & go-live | 20 | 5 % |
| E · Hypercare | 40 | 10 % |

Pasukan yang dicadangkan: 1 ketua penyelesaian / PM (separuh masa), 2 pembangun backend, 1 pembangun frontend, 1 pembangun HIS (Vaadin 7, outbox), 1 QA, 1 ketua perubahan dan latihan daripada HSI.

## 5. Kebergantungan kepada hospital

| Kebergantungan | Diperlukan menjelang | Pemilik | Jika lewat |
|---|---|---|---|
| Kelulusan HOD IT dan tiga keputusan (skop, pegawai perhubungan, kelulusan perubahan HIS) | Mgg 0 | HOD IT | Semuanya beranjak |
| Pegawai perhubungan daripada IT HSI | Mgg 1 | HOD IT | Temu bual discovery tertangguh |
| Senarai stesen pilot, kod HIS, sasaran KPI (OQ-11, OQ-12) | Mgg 4 | IT HSI, Unit Kualiti | Data seed kekal sebagai sampel kanonik |
| Instance ujian HIS di HSI (atau salinan di infrastruktur projek dengan data tanpa nama) | Mgg 12 | IT HSI, pasukan projek | UAT tertangguh |
| Tetingkap perubahan bagi keluaran HIS di HSI (OQ-15) | Mgg 6 | HOD IT | Go-live tertangguh |
| Kontrak gateway SMS (OQ-04) | Mgg 10 | IT HSI | Pilot bermula dengan push sahaja berserta SMS kaunter |
| Keputusan pengehosan produksi (OQ-14) | Mgg 14 | HOD IT | UAT di infrastruktur projek; go-live tertangguh |
| Inventori hardware iQMS (OQ-13) | Mgg 3 | IT HSI | Peranti gantian dipesan lewat |
| Atribut CAS dan akaun servis | Mgg 8 | IT HSI | Dev login digunakan dalam UAT sahaja |

## 6. Risiko

| Risiko | Kebarangkalian / impak | Mitigasi | Pemilik |
|---|---|---|---|
| Keluaran HIS di HSI tertangguh akibat tetingkap perubahan atau kebimbangan regresi | Sederhana / tinggi | Outbox dan skrin dibina sebagai modul HIS terasing; UAT dalam instance ujian HIS; feature flag; laluan hotfix | Ketua HIS |
| Gangguan rangkaian hospital antara klinik dan pelayan QMS | Sederhana / tinggi | Edge node, fallback polling, mod kaunter kiosk | Platform |
| Pengehosan produksi lewat diputuskan | Sederhana / sederhana | Reka bentuk boleh di-deploy di MyGovCloud atau pelayan HSI; gate keputusan pada minggu 14 | HOD IT, PM |
| Pengguna iPhone tidak memasang PWA | Tinggi / sederhana | Fallback SMS selepas `SMS_FALLBACK_SEC`; poster menerangkan Add to Home Screen | Produk |
| Doktor mengabaikan panel panggilan | Sederhana / tinggi | Satu klik dalam skrin sedia ada; serve-start tersirat; super-user; dashboard menunjukkan penggunaan | Ketua klinik |
| Isu SDK atau pemacu pembaca MyKad pada kiosk | Sederhana / sederhana | Kemasukan QR dan MRN dahulu; MyKad ditambah dalam fasa binaan | Frontend |
| Titik tangkapan kod HIS tidak lengkap (event terlepas) | Sederhana / sederhana | Tinjauan kod; contract test pada outbox; fallback polling pada view | Ketua integrasi |
| Kos SMS melebihi bajet | Sederhana / rendah | Laporan kos mingguan; kempen penggunaan push | PM |
| Spek dan SRS menyimpang | Sederhana / sederhana | Eksport SRS dan selaraskan pada minggu 1 ([source/README.md](../../source/README.md)) | Ketua penyelesaian |

## 7. Tadbir urus

- Semakan kemajuan mingguan 30 minit dengan IT HSI (halaman status: *Kemajuan QMS HSI*).
- Steering dua minggu sekali dengan HOD IT: risiko, keputusan, penjadualan keluaran HIS.
- Semakan go/no-go sebelum setiap go-live klinik (kriteria dalam [spec/12 §3](../spec/12-migration-iqms.md)).
- Kawalan perubahan: sebarang perubahan kepada skop atau tiga keputusan dilog sebagai ADR atau perubahan backlog dengan pengesahan HOD IT.
