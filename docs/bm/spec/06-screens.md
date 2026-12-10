# 06 · Skrin

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** katalog 20 skrin prototaip sebagai `SCR-nn`: tujuan, pengguna sasaran, data dipaparkan, tindakan serta endpoint dan acara yang digunakannya. Kelakuan *dirujuk*, bukan ditakrif semula: keadaan dalam [01](01-domain-model.md), susunan dalam [02](02-queue-algorithm.md), endpoint dan acara dalam [04](04-api.md), notifikasi dalam [07](07-notifications.md).

Sumber: kanvas prototaip (Bahasa Inggeris dan Bahasa Melayu, 20 artboard setiap satu, 6 Dis 2026). Skrin pesakit dan skrin paparan ialah **reka bentuk produk** untuk aplikasi Angular. Skrin staf dan admin adalah **aliran dan kandungan sahaja**: skrin ini dibina semula di dalam HIS menggunakan Vaadin 7 mengikut tema HIS (REQ-21, [ADR-0003](../../adr/0003-staff-ui-vaadin7-inside-his.md)), kecuali skrin konfigurasi admin SCR-19 dan SCR-20 yang kekal dalam aplikasi `staff-web` QMS ([ADR-0020](../../adr/0020-admin-settings-in-qms-web.md)).

## 1. Aplikasi dan pengguna sasaran

| Aplikasi | Teknologi | Skrin | Pengguna sasaran | Pengesahan |
|---|---|---|---|---|
| Kiosk | Angular, sentuh 768×1024, `frontend/apps/kiosk` | SCR-01, SCR-02 | Pesakit di pintu masuk | Kunci peranti |
| PWA Pesakit | Angular + `@angular/pwa`, telefon diutamakan, `frontend/apps/patient` | SCR-03 hingga SCR-10 | Pesakit di telefon sendiri | Token pesakit |
| Paparan | Angular, `frontend/apps/tv-display`, `door-display` | SCR-14, SCR-15 | Ruang menunggu, bilik konsultasi | Kunci peranti |
| Staf (HIS) | Vaadin 7 di dalam HIS melalui `qms-client`; `frontend/apps/staff-web` sementara dalam skeleton | SCR-11 hingga SCR-13, SCR-21 | Staf kaunter, klinik, farmasi | CAS → JWT |
| Pengurusan (HIS) | Vaadin 7 di dalam HIS | SCR-16 hingga SCR-18 | Unit IT, pengurusan | CAS → JWT, peranan ADMIN / MANAGEMENT |
| Tetapan admin (QMS) | Angular, `frontend/apps/staff-web` laluan `/settings` (kekal, [ADR-0020](../../adr/0020-admin-settings-in-qms-web.md)) | SCR-19, SCR-20 | Unit IT | CAS → JWT, peranan ADMIN |

## 2. Skrin pesakit

| Id | Skrin (fail kanvas) | Tujuan | Data dipaparkan (sumber) | Tindakan → API | Acara langsung | REQ | Penghantaran |
|---|---|---|---|---|---|---|---|
| SCR-01 | Kiosk: imbas MyKad / QR (`KioskWelcome`) | Titik masuk; pilihan bahasa; dua kaedah check-in; ubah hala walk-in; bantuan | Nama fasiliti, masa, 4 butang bahasa, "Langkah 1 daripada 2", kaunter untuk walk-in (konfigurasi) | Masukkan MyKad / Imbas QR → API-D01; Perlukan bantuan → memberi isyarat kepada kaunter (nota API-D09) | — | REQ-03, REQ-14 | Skeleton (QR/MRN), Pilot (MyKad) |
| SCR-02 | Kiosk: ID Lawatan dan perjalanan (`Main`) | Mengesahkan identiti, memaparkan nombor giliran dan perjalanan hari ini | Nombor giliran (besar), "satu nombor untuk N temujanji", QR tracker, langkah perjalanan dengan lokasi dan petunjuk (Pergi sekarang / Seterusnya / Terakhir), nota virtual queue | Hantar pautan ke telefon → API-D03; Cetak tiket → API-D02 `print:true` | — | REQ-01, REQ-03, REQ-07 | Skeleton |
| SCR-22 | Kiosk: bayaran (`Payment`) | Mengutip fi pendaftaran sebelum nombor apabila lokasi menghidupkan bayaran sendiri ([13](13-self-payment.md)) | Amaun daripada HIS, DuitNow QR iPayment, "menunggu pengesahan" dengan baki minit, Batal → kaunter; keadaan tamat (gagal, dibatalkan, tamat tempoh); slip tiket kemudian menunjukkan nombor resit atau "dikecualikan" | Daftar masuk & bayar → API-D10; polling → API-D11; Batal → API-D12 | — | REQ-39, REQ-40, REQ-41 | **Dibina 10 Dis 2026** (gerbang tiruan) |
| SCR-03 | PWA: peringatan 3 hari (`Reminder`) | Halaman pendaratan peringatan daripada push atau SMS; sahkan atau jadual semula | Tarikh, slot ketibaan, senarai temujanji dengan nota persediaan, senarai barang perlu dibawa, saranan notifikasi | Saya akan hadir → API-P09; Mohon tarikh baharu → API-P10; Hidupkan notifikasi → API-P07 | — | REQ-02, REQ-36 | Pilot |
| SCR-04 | PWA: tracker giliran (`Tracker`) | Kedudukan langsung semasa lawatan | Nombor giliran, stesen semasa, bilangan orang di hadapan, anggaran, sedang dipanggil, senarai semak perjalanan dengan masa, nota virtual queue | Hidupkan notifikasi → API-P07; Saya di sini / Tunggu di tempat lain → API-P05 | API-P04: EV-09, EV-10, EV-11 | REQ-07, REQ-08 | Skeleton |
| SCR-05 | PWA: giliran anda dipanggil (`Called`) | Notis panggilan skrin penuh | Nombor giliran, bilik atau kaunter, stesen, nota tahan selepas 3 panggilan | Saya dalam perjalanan → API-P06; Arah (pautan) | EV-10 | REQ-09, REQ-20 | Skeleton (melalui EV), Pilot (push) |
| SCR-06 | PWA: lawatan selesai (`Done`) | Ringkasan dan maklum balas | Masa setiap stesen, jumlah masa, temujanji seterusnya dan nota peringatan, penilaian 1–5, notis tamat tempoh pautan | Nilai → API-P11 | EV-11 | REQ-10, REQ-13 | Pilot |
| SCR-07 | PWA: cari tiket saya (`LostTicket`) | Mendapatkan semula kedudukan tanpa log masuk | Input fasiliti, servis, nombor; kad hasil dengan status dan bilangan orang di hadapan | Cari tiket → API-P12; Buka tracker → API-P13 (menambah langkah 4 digit akhir IC / MRN) | — | REQ-11 | Pilot |
| SCR-08 | PWA: direktori fasiliti (`Facilities`) | Titik masuk berbilang tapak | Carian, penapis jenis, kad fasiliti dengan servis dan waktu operasi | Tiket hari ini → SCR-07; Hubungi, Lokasi (pautan) → API-P14 | — | REQ-12 | Kemudian |
| SCR-09 | PWA: temujanji saya (`MyAppointments`) | Temujanji HIS akan datang, tanpa log masuk | Kad bertarikh: item, cip Disahkan / Belum disahkan / peringatan 3 hari, waktu buka check-in | Sahkan kehadiran → SCR-03; Imbas QR klinik → SCR-10 | — | REQ-06 | Pilot |
| SCR-10 | PWA: daftar masuk sendiri melalui QR poster (`SelfCheckinPage`, laluan `/daftar?lokasi=…&kod=…`) | QR poster → MRN atau IC → temujanji hari ini → daftar masuk, membayar di telefon jika lokasi mengutip fi ([13](13-self-payment.md)); tiada kiosk, tiada akaun | Nama lokasi, togol MRN / IC, nama disamarkan, temujanji hari ini (masa, klinik), siri dan kaunter, nota fi, kategori yang boleh diisytiharkan, nota tetingkap; sudah daftar masuk → "Lihat giliran saya"; ralat: tiada temujanji, poster salah, terlalu banyak cubaan, perlu ke kaunter | Cari → API-P01; Daftar masuk (& bayar) → API-P15 → telefon membuka `pay_url`, API-P13 `/return` mendarat di SCR-03; Lihat giliran saya → SCR-03 | — | REQ-05, REQ-37, REQ-41 | ★ dibina 10 Dis 2026 (aplikasi kamera telefon membuka URL poster; tiada kamera dalam aplikasi) |

## 3. Skrin staf (di dalam HIS)

| Id | Skrin (fail kanvas) | Tujuan | Data dipaparkan (sumber) | Tindakan → API | Acara langsung | REQ | Penghantaran |
|---|---|---|---|---|---|---|---|
| SCR-11 | Panel panggilan di dalam HIS (`StaffCall`) | Memanggil pesakit seterusnya dari skrin rekod pesakit | Panel: stesen dan bilik, nombor giliran sedang dilayan + status, bilangan (menunggu, dipanggil, selesai, no-show, keutamaan); grid: ID Lawatan, label status/kategori, pesakit (nama, umur, jantina, MRN, IC disamarkan), masa temujanji, menunggu, perjalanan dengan tanda semak | Call next → API-S03; Recall → API-S04; Skip → API-S05; Pindah → API-S09; Selesai → API-S08 (mula layan tersirat mengikut konfigurasi stesen); Panggil pada baris (kecemasan/luar susunan, mengikut peranan) → API-S03 dengan `entry_id` | API-S02: EV-01..EV-07, EV-12 | REQ-21, REQ-20 | Skeleton (staff-web), Pilot (Vaadin) |
| SCR-12 | Konsol kaunter pendaftaran (`Counter`) | Check-in manual, walk-in, pemantauan pesakit di hospital | Borang: MyKad/MRN, keutamaan, stesen pertama; sepanduk pesakit dengan temujanji HIS hari ini; nombor giliran terakhir; grid: ID Lawatan, pesakit, stesen semasa, seterusnya, menunggu, penanda (Belum aktif) | Cipta ID Lawatan / Walk-in → API-S11; Cetak → API-S16; Hantar SMS → API-S15; Benarkan kemasukan awal → API-S14; Pindah → API-S09; Tambah stesen → API-S13; carian → API-S12 | API-S02 bagi setiap stesen (pilihan) | REQ-04, REQ-22 | Pilot |
| SCR-13 | Konsol farmasi (`Pharmacy`) | Menggerakkan preskripsi melalui peringkat dan memanggil ke kaunter | Ringkasan: bilangan setiap peringkat, kaunter C1–C4 dengan nombor giliran semasa, TAT median/P90/sasaran; panel sedang dilayan; grid: ID Lawatan, pesakit, klinik, item, peringkat, minit | Mula sediakan / Tanda sedia → API-S17; Call next ke kaunter N → API-S03; Recall → API-S04; No-show → API-S06 (peraturan 3 panggilan terpakai, sama seperti klinik) | API-S02 | REQ-23, REQ-16 | Skeleton (peringkat, panggilan), Pilot (penuh) |
| SCR-21 | Skrin ketibaan kaunter (`Arrival`) | Pengimbas QR kaunter klinik: pesakit mengimbas QR slip atau telefon apabila tiba (REQ-43) | Kotak imbasan kekal fokus untuk pengimbas; bilangan menunggu; kad keputusan: nombor tiket besar, nama bersamar, "*n* di depan · anggaran *m* minit", atau "sudah direkod pada hh:mm", atau sebab (bukan di stesen ini, belum daftar masuk, tamat tempoh, tidak dikenali); kosong selepas beberapa saat | Imbasan atau nombor ditaip → API-S22 | API-S02 (EV-14 mengemas kini lajur kehadiran panel panggilan) | REQ-43 | **Dibina 10 Dis 2026** (`staff-web` `/arrive/:stationId`) |

## 4. Paparan awam

| Id | Skrin (fail kanvas) | Tujuan | Data dipaparkan | Sumber | REQ | Penghantaran |
|---|---|---|---|---|---|---|
| SCR-14 | TV ruang menunggu (`TV`) | Mengumumkan panggilan bagi satu atau lebih stesen | Nama ruang, jam, nombor giliran "Sedang memanggil" + bilik, panggilan terkini (nombor giliran + bilik, penanda keutamaan), nota kaki; klip audio bagi setiap panggilan dalam 4 bahasa | API-D04 (EV-03, EV-04, EV-08, EV-12), fallback API-D05; klip API-D08 | REQ-25, REQ-37 | Skeleton (visual), Pilot (audio) |
| SCR-15 | Paparan pintu bilik (`DoorDisplay`) | Di luar setiap bilik konsultasi | Bilik, stesen, doktor bertugas (nama dibenarkan: staf, bukan pesakit), nombor giliran "Sila masuk", tiga seterusnya | API-D06 (EV-03..EV-06), fallback API-D07 | REQ-26, REQ-37 | Skeleton |

Kedua-duanya memaparkan nombor sahaja (INV-9). Artboard TV berukuran 1238×662 pada kanvas tetapi aplikasi menyasarkan panel 1920×1080 dan 1280×720.

## 5. Skrin pengurusan dan admin (di dalam HIS)

| Id | Skrin (fail kanvas) | Tujuan | Data dipaparkan | Tindakan → API | REQ | Penghantaran |
|---|---|---|---|---|---|---|
| SCR-16 | Dashboard pengurusan (`Dashboard`) | KPI langsung dengan drill-down | Pesakit hari ini (telah check-in, di hospital, selesai, % no-show), masa menunggu setiap stesen (median), jubin KPI (door-to-doctor, TAT farmasi, no-show, kepuasan), pecahan notifikasi (push / SMS / gagal), grid stesen (menunggu, median, P90, status Normal / Hampir sasaran / Melebihi sasaran), peta haba waktu puncak, amaran | Penapis tarikh dan jabatan, Export → API-A10, API-A11, API-A12 | REQ-31 | Skeleton (API-A10), Pilot |
| SCR-17 | Report (`Reports`) | Menjana, export dan menjadualkan | Parameter (jenis, dari, hingga, jabatan); katalog 7 report dengan keterangan; report berjadual (nama, jadual, penerima) | Jana / PDF / Excel → API-A13; Tambah / Sunting / Padam jadual → API-A14 | REQ-32 | Pilot |
| SCR-18 | Monitor integrasi HIS (`Integration`) | Kesihatan sambungan HIS | Status sambungan, mesej terakhir, kependaman; mesej hari ini mengikut jenis (ADT, SIU, ORM, RDE); panggilan API (call-next, serve-complete, transfer); DLQ dan cubaan semula; grid log (masa, arah, jenis, rujukan, status) | Penapis → API-A07; Cuba semula → API-A08; kesihatan → API-A09 | REQ-30 | Pilot (API-A09 dalam skeleton) |
| SCR-19 | Admin: stesen dan peraturan (`AdminRules`) | Mengkonfigurasi stesen dan journey engine | Grid stesen (nama, kod HIS, kaunter/bilik, waktu operasi, kapasiti, status); grid peraturan (jenis, teks peraturan, nota) | Tambah / Sunting stesen → API-A02; Tambah / Sunting peraturan → API-A03 | REQ-28, REQ-15 | Pilot (data awal dimuatkan dalam skeleton) |
| SCR-20 | Admin: notifikasi dan keutamaan (`AdminNotify`) | Mengkonfigurasi saluran, jadual, templat, keutamaan | Saluran (Web Push hidup, fallback SMS hidup, WhatsApp mati); jadual (peringatan, 5 lagi, dipanggil, no-show); editor templat dengan bahasa dan pemegang tempat (placeholder); grid keutamaan (kategori, awalan, pemberat, sumber) | Simpan → API-A05, API-A04 | REQ-29, REQ-18 | Pilot |

### Katalog report (SCR-17)

| Report | Kandungan | Sumber |
|---|---|---|
| Masa menunggu setiap stesen | Median, P90, % dalam sasaran; harian dan bulanan | CallEvent, KpiSnapshot |
| TAT farmasi | Masa saringan, penyediaan dan pendispensan bagi setiap preskripsi | Peringkat QueueEntry |
| No-show dan kehadiran | Kadar no-show, pengesahan peringatan, jadual semula bagi setiap klinik | Appointment, Notification |
| Produktiviti kaunter | Daya pemprosesan setiap kaunter atau bilik setiap jam | CallEvent |
| Notifikasi dan kos SMS | Push berbanding SMS, kadar kegagalan, anggaran penjimatan | Notification |
| Kepuasan pesakit | Skor 1–5 selepas lawatan, mengikut jabatan | Feedback |
| Perbandingan tempoh | Masa menunggu dan no-show mengikut klinik, satu tempoh berbanding tempoh yang lain (menggantikan perbandingan garis dasar iQMS, ditarik balik 6 Dis 2026) | KpiSnapshot |

Dijadualkan secara lalai: *Ringkasan KPI harian* pada 17:00 kepada Pengarah dan Timbalan Pengarah; *Report bulanan unit kualiti* pada hari bekerja pertama kepada Unit Kualiti.

## 6. Shell HIS: nota reka bentuk untuk binaan Vaadin 7

Prototaip staf dan admin (6 Dis) meniru rupa HIS@KKM supaya kandungannya sesuai dengan skrin hos. Ini adalah **nota reka bentuk**, bukan keperluan QMS; rupa akhir mengikut tema dan komponen HIS.

- Bar atas: menu, logo hospital dan HIS, nama hospital dan jabatan dalam huruf besar, tarikh Gregory dan Hijrah, nama pengguna, kiraan detik sesi, ikon loceng / bantuan / pembesar suara.
- Rel kiri ikon modul HIS; skrin QMS dibuka sebagai halaman dalam navigasi HIS.
- Baris tajuk: tajuk halaman, butang tindakan berwarna (staf: Panggil, Giliran, Paparan, Rekod, Pindah, Cetak; admin: Dashboard, Report, Integrasi, Peraturan, Notifikasi), ikon maklumat dan grid, kotak penapis.
- Jalur carian dengan input, dropdown, butang Search dan Reset; cip penapis "Show :"; "Total Record : N"; grid berjalur; masa menunggu dalam italik sebagai "(n min)"; sel pesakit sebagai nama di atas "age yrs | Sex | MRN".
- Arial di seluruh skrin; medan wajib ditanda dengan `*`; tarikh dalam format dd/mm/yyyy.
- Masa nyata: HIS tidak mendayakan Vaadin `@Push` (kebergantungan diisytiharkan tetapi tidak digunakan dan servlet tidak berupaya async), maka panel QMS disegarkan dengan `UI.setPollInterval` setiap 3–5 s terhadap API-S01 (atau API-S02 yang digunakan di sisi pelayan jika push didayakan kemudian); perintah sebagai REST melalui `qms-client` dengan `Idempotency-Key`.
- Titik pemasangan (mount point) yang ditemui dalam kod HIS (tinjauan 6 Dis 2026): panel panggilan setiap pesakit (SCR-11) sebagai kad baharu dalam grid `dashboardPanels` milik `PatientDashboardView` atau dalam `PatientHeader`; butang panggilan pada senarai kerja `TodayEncounterView` dan `TodayAppointmentView`; konsol farmasi di sebelah `PharmacyOrderList`; skrin kaunter, dashboard dan admin sebagai kelas View baharu yang didaftarkan melalui baris `ref_main_menu` dan `main_menu_access`. Logik baharu diletakkan dalam subkelas, bukan sekali-kali dalam kelas `@DesignRoot` yang dijana.
- Identiti dan lokasi: `qms-client` menghantar `uid_userid` dan `sessionLocation` sesi HIS bersama setiap perintah ([08 §2](08-security-pdpa.md)); titik servis untuk call-next diterbitkan daripada `sessionLocation` dan boleh diganti pada skrin.
- Medan manual `qms_no` sedia ada pada `EncounterPagesView` dan paparannya pada `TodayEncounterView` digantikan dengan nombor giliran yang dibaca daripada `qms_visit_link` ([05 §4](05-his-integration.md)).

## 7. Siri tiket pada skrin (8 Dis 2026)

Model siri dalam [02 §8](02-queue-algorithm.md) mengubah skrin berikut; baris di atas kekal sah selain itu.

- **SCR-01 / SCR-02 kiosk:** kiosk memilih siri daripada temujanji HIS dan data keutamaan, jadi pesakit tidak lagi perlu membaca kad di kaunter. Slip dan SCR-02 memaparkan siri dan kaunternya, cth. "B0157 · Pangkal 2 · Kaunter 5–7". Peraturan REDIRECT memaparkan mesejnya dan bukan tiket (EC-24). Butang "penderma darah" membolehkan penderma mengisytiharkan diri untuk siri C, disahkan di kaunter.
- **SCR-12 kaunter pendaftaran:** konsol hanya memanggil siri yang ditetapkan kepada kaunter itu; ia boleh membuang kategori yang tidak dapat dibuktikan (EC-23) dan memilih siri bagi pesakit tanpa temujanji.
- **SCR-14 TV:** setiap panggilan memaparkan siri dan kaunternya di bawah bilik ("Pangkal 3 · Kaunter 8–10"); peranti `tv-3` (kunci dev `dev-tv-3`) memaparkan dewan pendaftaran utama.
- **SCR-19 admin (`staff-web` QMS `/settings`):** tab baharu untuk mengedit lokasi pengeluaran, siri, kaunter bagi setiap siri dan peraturan siri, dengan pratonton "pesakit ini akan mendapat siri …".

## 8. Data sampel

Semua skrin mesti dibina semula berdasarkan set data kanonik ([01 §7](01-domain-model.md)); prototaip semasa membawa nombor giliran sampel yang tidak konsisten (pesakit yang sama di bawah nombor yang berbeza, A1033 diberikan kepada dua orang, susunan panggilan FIFO). Set data tersebut, bukan prototaip, menjadi rujukan muktamad bagi contoh dan fixture ujian.

---
*Keperluan diliputi: definisi SCR untuk REQ-02..REQ-12, REQ-14, REQ-21..REQ-23, REQ-25, REQ-26, REQ-28..REQ-32.*
