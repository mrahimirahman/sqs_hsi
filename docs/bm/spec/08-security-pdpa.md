# 08 · Keselamatan dan PDPA

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** identiti dan kelayakan, reka bentuk token pesakit, kawalan check-in kendiri, pengelasan dan peminimuman data, pengelogan dan audit, pengekalan, dan asas perundangan. Endpoint ada dalam [04](04-api.md).

## 1. Pemalar

| Pemalar | Lalai | Maksud |
|---|---|---|
| `TOKEN_EXPIRY` | 23:59:59 waktu tempatan fasiliti pada `service_date` token | Tamat tempoh setiap token pesakit (INV-7) |
| `LOOKUP_ATTEMPTS` | 5 setiap jam bagi setiap IP dan setiap fasiliti | Cubaan gagal yang dibenarkan pada API-P01 dan API-P13 sebelum 429 |
| `GEOFENCE_RADIUS_M` | 300 | Jejari lalai di sekitar pusat fasiliti bagi semakan lokasi check-in kendiri |
| `STAFF_JWT_TTL` | 8 h | Jangka hayat JWT staf; disegarkan melalui CAS selagi sesi HIS masih aktif |

## 2. Identiti dan kelayakan

| Prinsipal | Cara dikenal pasti | Kelayakan | Tempat ia boleh memanggil | Dikeluarkan dan dibatalkan oleh |
|---|---|---|---|---|
| Pesakit | Satu Lawatan atau Temujanji, bukan sekali-kali individu | Token legap `pt_` + 128-bit rawak, disimpan sebagai cincangan SHA-256 dengan skop dan tamat tempoh | `/public/**` | Dikeluarkan semasa check-in, SMS, kaunter, check-in kendiri atau pemulihan; dibatalkan apabila Lawatan terminal atau oleh staf |
| Peranti | Entri pendaftaran peranti | Kunci rawak bagi setiap peranti dalam `X-Device-Key`, di-hash semasa disimpan, serta allow-list IP fasiliti | `/device/**` bagi stesennya sahaja | Admin mencipta dan memutar (API-A06) |
| Staf | Prinsipal CAS 3.6 (SSO hospital sedia ada) | JWT QMS (RS256) dengan `sub`, `roles`, `station_ids`, `facility`, `exp` | `/staff/**`, `/admin/**` mengikut peranan | API-S19 menukar tiket perkhidmatan CAS; pembatalan melalui log keluar CAS dan TTL pendek ([ADR-0009](../../adr/0009-cas-to-internal-jwt.md)) |
| Pelayan HIS (qms-client) | Akaun perkhidmatan | Token client-credentials + allow-list IP ke pelayan aplikasi HIS; `X-Acting-User` = nama pengguna CAS (`request.getRemoteUser()`, sama dengan `userid.uid_userid`) dan `X-Acting-Location` = `sessionLocation` sesi HIS (bilik atau kaunter yang diselesaikan daripada mesin log masuk), kedua-duanya diambil oleh `qms-client` daripada sesi HIS; HIS menggunakan pengesah CAS 2.0 dan tidak menggunakan sebarang atribut CAS, maka peranan dan stesen datang daripada sesi HIS, bukan daripada CAS | `/staff/**` | Admin mengeluarkan; audit merekodkan kedua-dua akaun perkhidmatan dan pengguna yang bertindak |
| his-adapter, notification-worker | Perkhidmatan dalaman | mTLS atau client credentials dalam rangkaian dalaman | `/integration/**`, RabbitMQ | Platform |

Peranan: COUNTER, CLINIC, PHARMACY, ADMIN, MANAGEMENT. Sesuatu perintah dibenarkan hanya jika peranan sepadan dengan endpoint dan stesen entri tersebut ada dalam `station_ids` JWT (atau peranan ialah ADMIN).

## 3. Reka bentuk token pesakit (REQ-13)

- Tiada akaun pesakit, kata laluan atau OTP. Token itu sendiri ialah keupayaan (capability): sesiapa yang memegang pautan dapat melihat kedudukan giliran dan perjalanan lawatan tersebut.
- Skop VISIT: tracker, kehadiran, maklum balas, langganan push. Skop APPOINTMENT: *Temujanji saya*, sahkan, jadual semula, check-in. Check-in menukar token APPOINTMENT kepada token VISIT.
- Tamat tempoh `TOKEN_EXPIRY`; Lawatan terminal membatalkan semua tokennya (INV-7). Selepas tamat tempoh, halaman memaparkan "Pautan ini telah tamat tempoh" dengan laluan masuk cari tiket saya.
- Token muncul dalam pautan SMS (`/t/<token>`), kod QR kiosk dan tiket bercetak. Kod QR bercetak ialah pendedahan utama; tiket menyatakan "Simpan slip ini".
- Had kadar bagi setiap token: 60 permintaan seminit; strim SSE dikira sebagai satu.

## 4. Kawalan check-in kendiri dan carian (REQ-05, REQ-11)

| Kawalan | Peraturan |
|---|---|
| QR poster | Mengekod fasiliti, stesen dan HMAC yang ditandatangani dengan `Station.poster_qr_secret`; diputar dengan mencetak semula poster; API menolak tandatangan yang tidak dikenali atau telah dibatalkan. |
| Skop padanan | API-P01 memadankan hanya temujanji **hari ini** di **stesen tersebut** bagi IC atau MRN yang diberikan; tiada yang lain boleh dicari. |
| Penyamaran | Respons memaparkan nama yang disamarkan (huruf pertama setiap perkataan, cth. "N*** A*** B*** K****") dan masa temujanji, supaya IC yang salah tidak mendedahkan identiti orang lain. |
| Cubaan | `LOOKUP_ATTEMPTS` kegagalan bagi setiap IP dan setiap fasiliti setiap jam, kemudian 429 bagi baki jam tersebut; kaunter juga disimpan bagi setiap cincangan IC untuk memperlahankan penghitungan (enumeration). |
| Lokasi | Jika pelayar memberikan kebenaran lokasi, check-in diterima hanya dalam lingkungan `GEOFENCE_RADIUS_M` dari pusat fasiliti; jika ditolak atau tidak tersedia, check-in diterima tetapi ditanda `location_unverified` dan kaunter dapat melihatnya. QR poster itu sendiri ialah bukti kehadiran utama. |
| Tetingkap | Ditolak sebelum `CHECK_IN_WINDOW_MIN` (EC-14). |
| Cari tiket saya | API-P12 mengembalikan nombor sahaja. API-P13 (memulihkan pautan tracker) memerlukan 4 digit akhir IC atau MRN dan dihadkan seperti di atas; ia tidak sekali-kali mengembalikan nama. |

## 5. Pengelasan dan peminimuman data (REQ-37)

| Kelas | Contoh | Tempat ia boleh muncul | Perlindungan |
|---|---|---|---|
| Awam | Nombor giliran, nama stesen, label bilik, anggaran | TV, pintu, cari tiket saya, SSE ke peranti | INV-9: tiada maklumat pengenalan di sebelahnya |
| Dalaman | Bilangan, KPI, agregat | Dashboard, report | Peranan MANAGEMENT atau ADMIN |
| Sulit | Nama, MRN, umur, jantina, telefon, masa temujanji, perjalanan | Skrin staf, tracker pesakit sendiri (data sendiri sahaja), SMS (tidak sekali-kali nama) | Disulitkan semasa disimpan (`*_enc`), TLS semasa penghantaran, skop peranan dan stesen |
| Terhad | Nombor IC | Tidak sekali-kali disimpan secara jelas; `ic_hash` sahaja, dikira dengan garam (salt) bagi setiap fasiliti | Cincangan dibandingkan, tidak sekali-kali dipaparkan; 4 digit akhir disemak dengan mencincang input |
| Tidak dikutip | Diagnosis, hasil ujian, nama ubat, jumlah caj | Tiada di mana-mana | Adapter menggugurkan medan ini sebelum menerbitkan acara ([05 §4](05-his-integration.md)) |

Peraturan penyamaran: check-in kendiri memaparkan nama yang disamarkan; tracker memaparkan nama pesakit sendiri hanya jika PWA dibuka daripada QR kiosk atau SMS kaunter (kedua-duanya telah dikenal pasti) dan tidak sekali-kali pada cari tiket saya; paparan pintu bilik boleh memaparkan nama doktor (staf) tetapi tidak sekali-kali nama pesakit.

## 6. Pengelogan, audit dan pemantauan

- Log aplikasi membawa ID permintaan, ID token (awalan cincangan), MRN hanya pada tahap DEBUG dalam persekitaran bukan produksi, dan **tidak sekali-kali** nombor IC, nama atau nombor telefon. Pembersihan log dikuatkuasakan oleh penapis pengelogan yang disertai ujian.
- AuditLog (INV-10) merekodkan setiap perintah staf dan admin dengan pelaku, pengguna yang bertindak, tindakan, sasaran, sebelum/selepas dan ID permintaan; boleh dilihat dalam API-A15; dikekalkan mengikut §7.
- Event keselamatan yang dibangkitkan sebagai amaran: 401/403 berulang daripada satu IP, had carian dicapai, kunci peranti digunakan daripada IP yang tidak dijangka, kegagalan tandatangan JWT, pertumbuhan outbox atau DLQ.
- Rahsia (kunci JWT, kunci VAPID, kelayakan gateway SMS, kata laluan DB) disimpan dalam stor rahsia platform, tidak sekali-kali dalam repositori atau imej; prosedur putaran dalam [plan/04](../plan/04-environments-cicd.md).

## 7. Pengekalan (Lalai; sahkan dengan polisi rekod hospital)

| Data | Pengekalan | Kemudian |
|---|---|---|
| Lawatan, perjalanan, entri, acara panggilan dengan pengecam | 90 hari selepas tarikh servis | Dipseudonimkan: nama, telefon, MRN digantikan dengan pseudonim stabil bagi setiap pesakit; disimpan untuk KPI |
| Data operasi yang dipseudonimkan dan KpiSnapshot | 5 tahun | Dipadam |
| Temujanji dan cache pesakit daripada HIS | Selagi temujanji masih pada masa hadapan, kemudian seperti data Lawatan | Dipseudonimkan bersama lawatan |
| Langganan push | Hingga Lawatan terminal + 7 hari | Dipadam |
| Mesej integrasi (muatan) | 30 hari | Muatan dipadam; metadata disimpan 1 tahun |
| Log audit | 7 tahun | Diarkibkan mengikut peraturan rekod kerajaan |
| Maklum balas | Tanpa had tempoh, tanpa pengecam | — |

## 8. Asas perundangan

Akta Perlindungan Data Peribadi 2010 tidak mengikat Kerajaan Persekutuan (s.3(1)), tetapi projek ini menerapkannya sebagai **asas kontrak**, bersama-sama pekeliling pengurusan data sektor awam SPA 2/2021 dan polisi keselamatan ICT KKM (sahkan instrumen yang tepat semasa fasa penemuan (discovery), OQ-10). Implikasi praktikal sudah terkandung dalam fail ini: peminimuman, pengehadan tujuan (pengurusan giliran sahaja), tiada penggunaan sekunder data HIS, penyamaran pada apa-apa yang boleh dilihat pesakit, had pengekalan, dan audit.

## 9. Keselamatan aplikasi

- TLS 1.2+ di mana-mana; HSTS pada hos PWA; PWA dan kiosk menetapkan Content Security Policy yang ketat dan tidak sekali-kali memuatkan skrip pihak ketiga.
- Pengesahan input di pinggir API; muatan HL7 dan acara disahkan terhadap skema sebelum digunakan.
- Kebergantungan diimbas dalam CI (Trivy, SonarQube); imej dibina semula setiap bulan bagi tampalan imej asas ([plan/04](../plan/04-environments-cicd.md)).
- Kiosk berjalan dalam mod kiosk pelayar yang dikunci; agen pembaca MyKad mendedahkan hanya API loopback tempatan kepada aplikasi kiosk.
- Skrin Vaadin mewarisi keselamatan sesi HIS; `qms-client` menyimpan kelayakan perkhidmatan dalam konfigurasi pelayan HIS, tidak sekali-kali dalam pelayar.

---
*Keperluan diliputi: REQ-05 (kawalan), REQ-11, REQ-13, REQ-24, REQ-35, REQ-37.*
