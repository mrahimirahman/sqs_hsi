# 12 · Peralihan daripada iQMS

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** apa yang diperlukan untuk menggantikan iQMS (`MG-nn`, penomboran dikekalkan daripada seksyen 6 SRS supaya pemetaan kekal; item yang digugurkan tetap disenaraikan), kriteria go-live dan rollback, serta soalan discovery. Runbook minggu demi minggu terdapat dalam [plan/03-migration-cutover.md](../plan/03-migration-cutover.md).

> **Perubahan skop, 6 Dis 2026.** Klien mengesahkan bahawa **tiada migrasi data iQMS dan tiada kekangan daripada pihak iQMS**. Import data sejarah, operasi selari dan laporan perbandingan baseline digugurkan. iQMS hanya dimatikan bagi setiap klinik apabila QMS go-live di klinik tersebut.

## 1. Konteks

Hospital Sultan Ismail kini menggunakan iQMS: tiket mengikut stesen, paparan TV, pencetak tiket dan semakan QR pada tiket. QMS baharu menggantikannya **klinik demi klinik**. Hardware diguna semula di mana praktikal. Kembali kepada iQMS kekal boleh dilakukan untuk tempoh singkat selepas setiap go-live sebagai jaring keselamatan, kerana iQMS masih terpasang, bukan kerana ada data yang dipindahkan kembali.

## 2. Keperluan peralihan

| Id | Keperluan | Penerimaan | Status | Penghantaran |
|---|---|---|---|---|
| MG-01 | **Inventori untuk guna semula.** Rekodkan klinik dan kaunter yang menggunakan iQMS, volum harian, serta TV, pencetak tiket dan kiosk yang digunakan, bagi memutuskan apa yang diguna semula oleh QMS. | Helaian inventori dengan guna semula / ganti bagi setiap peranti (OQ-13) | Muktamad (dikurangkan) | Discovery |
| MG-02 | *Digugurkan 6 Dis 2026.* Import data sejarah sebagai baseline KPI. | — | Digugurkan | — |
| MG-03 | **Guna semula hardware.** TV, pencetak dan kiosk sedia ada diguna semula jika boleh menjalankan pelayar Chromium atau menerima kerja cetak ESC/POS; yang lain diganti. | Pelan peranti | Muktamad | Discovery |
| MG-04 | **Ubah hala titik masuk lama (pilihan).** Jika kod QR atau URL iQMS dicetak pada poster yang masih digunakan, ubah hala ke halaman *Find my ticket* QMS semasa peralihan; jika tidak, gantikan poster. | Poster diganti atau HTTP 301 disediakan | Lalai | Go-live |
| MG-05 | *Digugurkan 6 Dis 2026.* Operasi selari dengan penyelarasan. | — | Digugurkan | — |
| MG-06 | **Go-live klinik demi klinik dengan jaring keselamatan.** Setiap klinik dihidupkan pada hari Isnin selepas semakan go/no-go; iQMS kekal terpasang bagi klinik tersebut selama empat minggu dan boleh diaktifkan semula dalam tempoh satu hari bekerja jika pencetus dalam §3 berlaku. | Rollback diraptai sekali sebelum go-live pertama | Muktamad | Mgg 19–20 |
| MG-07 | **Peralihan staf dan pesakit.** Staf dilatih menggunakan skrin Vaadin sebelum go-live; pembantu lantai di ruang menunggu pada minggu pertama; papan tanda dalam empat bahasa menerangkan nombor tunggal. | Senarai kehadiran; papan tanda dipasang | Lalai | Mgg 17–21 |
| MG-08 | **Matikan iQMS.** Selepas setiap klinik pilot stabil selama empat minggu, iQMS dihentikan bagi klinik-klinik tersebut; IT HSI memutuskan tentang pengarkiban dan lesen. | Pengesahan (sign-off) HOD IT | Muktamad | Selepas minggu 24 |

## 3. Go-live dan rollback (MG-06)

**Kriteria go bagi setiap klinik** (disemak pada hari Jumaat sebelumnya):

1. UAT ditandatangani bagi skrin dan aliran klinik tersebut.
2. Integrasi HIS menghantar temujanji, pesakit dan preskripsi bagi kod klinik tersebut selama sekurang-kurangnya lima hari dalam persekitaran UAT.
3. Paparan dan pencetak dipasang dan diuji di klinik.
4. Staf dilatih; super-user dinamakan bagi setiap syif.
5. Rollback diraptai; iQMS dibiarkan terpasang dan didokumenkan.

**Pencetus rollback** (mana-mana satu, dalam tempoh empat minggu selepas go-live):

- Pesakit tidak dapat dipanggil selama lebih 30 minit dalam waktu operasi dan mod terhad ([09 §3](09-nfr-operations.md)) tidak memulihkan perkhidmatan.
- Data HIS bagi klinik tersebut hilang atau salah bagi satu sesi penuh dan penyelesaian manual tidak dapat dikekalkan.
- Pengarah hospital atau HOD IT memintanya.

**Prosedur rollback** (RB-08): umumkan di klinik; aktifkan semula iQMS bagi klinik tersebut; tukar paparan; kaunter mengeluarkan tiket iQMS; QMS terus berjalan dalam mod baca sahaja bagi klinik tersebut supaya data KPI tidak hilang; semakan pasca insiden dalam tempoh tiga hari bekerja sebelum sebarang go-live semula.

## 4. Baseline KPI tanpa data iQMS

Laporan *Perbandingan dengan baseline iQMS* digugurkan. QMS melaporkan peningkatan berbanding **dua minggu pertamanya sendiri** bagi setiap klinik (minggu 21–22 sebagai baseline, minggu-minggu berikutnya dibandingkan), dan berbanding sebarang angka yang telah dipegang oleh Unit Kualiti hospital, yang dimasukkan secara manual sebagai sasaran (OQ-11).

## 5. Soalan discovery untuk IT HSI (input kepada MG-01, MG-03)

1. Klinik dan kaunter yang menggunakan iQMS hari ini; volum tiket harian.
2. Hardware paparan: model TV, peranti pemain, keupayaan pelayar, port rangkaian.
3. Pencetak: model, antara muka (USB, LAN), saiz kertas; model kiosk.
4. Sama ada mana-mana poster atau slip membawa kod QR iQMS yang masih diimbas oleh pesakit (MG-04).
5. Siapa yang boleh mematikan iQMS bagi setiap klinik, dan tarikh tamat kontrak sokongan (untuk MG-08).

---
*Keperluan diliputi: MG-01, MG-03, MG-04, MG-06, MG-07, MG-08 (takrifan); MG-02 dan MG-05 digugurkan; menyokong REQ-31 dan REQ-32.*
