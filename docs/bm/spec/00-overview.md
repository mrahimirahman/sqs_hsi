# 00 · Gambaran Keseluruhan

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Status:** Draf v0.2 · Master Bahasa Inggeris · Keperluan adalah sementara (`REQ-nn`) sehingga diselaraskan dengan SRS (lihat [source/README.md](../../source/README.md)).

> **Pengesahan skop, 6 Dis 2026.** (1) Pasukan projek ialah **vendor HIS** dan memegang kod sumber HIS (`C:\hsi\hiskkm`): skrin Vaadin 7 dan integrasi dibina oleh pasukan projek, Dokumen Kawalan Antara Muka (Interface Control Document) menjadi spesifikasi antara muka dalaman, dan risiko "kerjasama vendor" ditarik balik ([ADR-0017](../../adr/0017-in-house-his-integration.md)). (2) **Tiada migrasi data iQMS** dan tiada kekangan daripada iQMS ([12](12-migration-iqms.md)). (3) **Pengehosan produksi** (MyGovCloud atau pelayan hospital) diputuskan kemudian, setelah sistem siap; pembangunan dan UAT dijalankan di infrastruktur pasukan projek ([plan/04](../plan/04-environments-cicd.md), OQ-14).

## 1. Tujuan

Hospital Sultan Ismail (HSI) menggunakan iQMS pada hari ini: nombor giliran yang berasingan di setiap stesen, pesakit yang tidak berani meninggalkan ruang menunggu, tiada susunan terurus antara makmal, klinik dan farmasi, staf bertukar-tukar antara HIS dan iQMS, tiada peringatan temujanji, dan KPI yang tidak dapat dilihat merentas stesen.

Sistem Pengurusan Giliran (QMS) yang baharu memberikan setiap pesakit **satu ID Lawatan untuk semua temujanji pada hari yang sama**, menyusun stesen secara automatik (makmal dahulu supaya hasil ujian siap, farmasi terakhir, Kaunter Hasil apabila terdapat caj), membolehkan pesakit menunggu di mana-mana sahaja dan dimaklumkan apabila giliran mereka hampir tiba, membolehkan staf **memanggil pesakit seterusnya dari dalam HIS**, dan memberikan pihak pengurusan KPI secara langsung. Sistem ini menggantikan iQMS klinik demi klinik.

Lima hasil yang mesti dicapai oleh sistem (daripada dek cadangan):

1. Satu ID Lawatan bagi setiap pesakit setiap hari.
2. Ruang menunggu yang kurang sesak melalui virtual queue.
3. Satu sistem untuk staf: panggil dari skrin HIS.
4. Lebih sedikit no-show melalui peringatan dengan pilihan sahkan / jadual semula.
5. KPI masa nyata dari peringkat hospital hingga ke stesen.

## 2. Skop

| Fasa | Minggu | Skop | Kriteria keluar |
|---|---|---|---|
| 0 · Penemuan & spesifikasi integrasi | 1–6 | Inventori perkakasan iQMS, spesifikasi antara muka HIS dalaman yang diterbitkan daripada kod sumber HIS, senarai stesen pilot dan kod HIS, sasaran KPI, persekitaran dev dan UAT | Spesifikasi integrasi ditandatangani oleh pasukan dan IT HSI |
| 1 · **Pilot** | 7–24 | Klinik pakar + farmasi pesakit luar di HSI, semua saluran pesakit, skrin staf dalam HIS, admin, KPI, iQMS dimatikan klinik demi klinik | Stabil 4 minggu selepas go-live |
| 2 · Makmal | +10 | Makmal darah sebagai stesen perjalanan dengan giliran sendiri (hirisan pertama, REQ-61, dibina pada 11 Dis 2026 terhadap HIS mock; titik tangkap HIS dan TAT makmal masih berbaki) | TAT makmal boleh dilihat |
| 3 · Seluruh hospital | +16 | Klinik dan kaunter yang selebihnya; kesediaan multi-fasiliti | SLA 99.5 %+ |

**Walking skeleton** (inkremen binaan pertama, [plan/01](../plan/01-walking-skeleton.md)) ialah hirisan hujung-ke-hujung yang nipis bagi Fasa 1 dengan HIS yang di-mock.

**Di luar skop pilot:** akaun atau log masuk pesakit, saluran WhatsApp, tempahan temujanji (kekal dalam HIS), kutipan bayaran di kaunter selain daftar masuk sendiri (REQ-40 hanya untuk daftar masuk sendiri), giliran pesakit dalam, aplikasi mudah alih natif, hospital kedua, migrasi data iQMS.

## 3. Aktor

| Aktor | Siapa | Berinteraksi melalui |
|---|---|---|
| Pesakit | Pesakit luar dengan satu atau lebih temujanji HIS pada hari ini, atau walk-in | Kiosk, PWA pada telefon sendiri, paparan TV dan paparan pintu bilik, SMS |
| Pendamping | Ahli keluarga yang bertindak bagi pihak pesakit warga emas atau OKU | Sama seperti pesakit |
| Staf kaunter | Kerani kaunter pendaftaran | Konsol kaunter (Vaadin 7 dalam HIS) |
| Staf klinik | Doktor atau jururawat di bilik konsultasi | Panel panggilan dalam rekod pesakit HIS |
| Ahli farmasi | Staf farmasi pesakit luar di peringkat saringan, penyediaan dan pendispensan | Konsol farmasi (Vaadin 7) |
| Pentadbir | Unit IT hospital | Tetapan QMS dalam `staff-web` (stesen, peraturan, siri tiket, notifikasi, [ADR-0020](../../adr/0020-admin-settings-in-qms-web.md)); monitor integrasi dalam HIS (Vaadin 7) |
| Pengurusan | Pengarah, timbalan pengarah, Unit Kualiti | Dashboard KPI, laporan, e-mel berjadual |
| HIS | HIS@KKM (Vaadin 7 / Hibernate / JDK 8), dikekalkan oleh pasukan projek, kod sumber di `C:\hsi\hiskkm` | Outbox di sisi HIS atau antara muka HL7; view baca-sahaja + CDC sebagai fallback ([05](05-his-integration.md)) |
| Peranti | Kiosk, TV, paparan pintu bilik, edge node | API peranti dengan kunci bagi setiap peranti |

## 4. Konteks sistem

```mermaid
flowchart LR
  subgraph LAN Hospital
    HIS[HIS@KKM<br/>Vaadin 7 · JDK 8<br/>kod sumber dipegang oleh pasukan projek]
    VS[Skrin staf & pengurusan<br/>Vaadin 7 dalam HIS · qms-client]
    ADM[Tetapan QMS<br/>staff-web /settings · Angular]
    HISDB[(Pangkalan data HIS<br/>jadual qms_outbox · view baca-sahaja)]
    KIOSK[Kiosk<br/>MyKad / QR]
    TV[TV + paparan pintu bilik]
    EDGE[Edge node<br/>relay paparan · cache audio]
  end
  subgraph Pengehosan QMS: MyGovCloud atau pelayan HSI, diputuskan kemudian
    GW[Gateway + CAS 3.6]
    CORE[qms-core<br/>Spring Boot 4 modulith]
    ADP[his-adapter<br/>relay outbox · HL7 · CDC]
    NW[notification-worker<br/>Web Push · SMS]
    PG[(PostgreSQL)]
    RD[(Redis)]
    MQ[(RabbitMQ)]
  end
  PWA[PWA Pesakit<br/>Angular]
  HISDB -- baris outbox / CDC --> ADP
  HIS -. HL7 jika enjin antara muka wujud .-> ADP
  ADP -- ID Lawatan + cap masa --> HISDB
  ADP <--> MQ <--> CORE
  VS -- REST + @Push --> GW --> CORE
  ADM -- REST --> GW
  KIOSK & TV & EDGE -- REST / SSE --> GW
  PWA -- REST / SSE --> GW
  CORE --> PG & RD
  CORE --> MQ --> NW
  NW -- push / SMS --> PWA
```

Pemilikan data: **jadual giliran induk berada dalam pangkalan data QMS**; HIS hanya menyimpan ID Lawatan dan cap masa utama yang dihantar balik oleh QMS ([ADR-0010](../../adr/0010-queue-numbers-in-qms-his-holds-visit-id.md)). QMS tidak sekali-kali menulis ke jadual HIS yang sedia ada; jadual milik QMS di dalam skema HIS, yang ditulis hanya oleh adapter, dibenarkan ([ADR-0017](../../adr/0017-in-house-his-integration.md)).

## 5. Daftar keperluan (sementara)

Pengecam adalah `REQ-nn` sehingga dipetakan kepada `FR-nn` SRS. *Status* dan *Penghantaran* mengikut legenda dalam [docs/README.md](../../README.md). Tingkah laku terperinci terdapat dalam fail yang dinamakan di bawah *Spek*.

### Pesakit

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-01 | Satu ID Lawatan bagi setiap pesakit setiap fasiliti setiap hari meliputi setiap temujanji dan setiap stesen yang dilawati pada hari tersebut. | Muktamad | Skeleton | 01 |
| REQ-02 | Peringatan temujanji 3 hari dan 1 hari sebelum, melalui Web Push atau SMS, dengan pilihan *Saya akan hadir* dan *Mohon tarikh baharu*. | Muktamad | Pilot | 07 |
| REQ-03 | Daftar masuk di kiosk melalui MyKad (agen pembaca setempat) atau dengan mengimbas QR daripada SMS atau slip temujanji; mencetak atau menghantar tiket. | Muktamad | Skeleton (QR/MRN), Pilot (MyKad) | 06, 04 |
| REQ-04 | Daftar masuk di kaunter pendaftaran, termasuk walk-in tanpa temujanji, kategori keutamaan, cetak tiket, hantar pautan SMS. | Muktamad | Pilot | 06, 04 |
| REQ-05 | Daftar masuk sendiri dengan mengimbas QR poster klinik dan memasukkan IC atau MRN; hanya memadankan temujanji hari ini di klinik tersebut; memaparkan nama yang disamarkan; percubaan terhad; semakan lokasi; dibuka `CHECK_IN_WINDOW_MIN` sebelum temujanji; staf kaunter boleh membenarkan kemasukan awal. | Muktamad | Pilot | 02, 06, 08 |
| REQ-06 | *Temujanji saya*: temujanji HIS yang akan datang tanpa log masuk, dengan keadaan Disahkan / Belum disahkan / Peringatan serta waktu pembukaan daftar masuk. | Muktamad | Pilot | 06 |
| REQ-07 | Tracker giliran pada telefon pesakit: bilangan orang di hadapan, anggaran masa menunggu, kemajuan perjalanan, nombor yang sedang dipanggil; kemas kini langsung tanpa muat semula. | Muktamad | Skeleton | 02, 04, 06 |
| REQ-08 | Virtual queue: pesakit boleh menunggu di mana-mana sahaja dan dimaklumkan apabila `FIVE_LEFT_THRESHOLD` nombor lagi berbaki; panggilan kepada pesakit maya ditahan (hold) apabila ruang menunggu melebihi kapasiti. | Muktamad | Pilot (notifikasi), Skeleton (posisi) | 02, 07 |
| REQ-09 | Apabila dipanggil, pesakit dimaklumkan bilik atau kaunter pada telefon, TV dan pintu bilik; pesakit boleh menjawab *Saya dalam perjalanan*. | Muktamad | Skeleton (paparan), Pilot (push) | 04, 06 |
| REQ-10 | Pada akhir lawatan: masa di setiap stesen, jumlah masa, temujanji seterusnya, penilaian kepuasan 1–5. | Muktamad | Pilot | 06 |
| REQ-11 | *Cari tiket saya*: fasiliti + servis + nombor giliran mendapatkan kembali tiket hari ini; tiada nama atau IC. | Muktamad | Pilot | 06, 08 |
| REQ-12 | Direktori fasiliti yang menyenaraikan hospital dan klinik kesihatan di QMS, dengan tindakan tiket hari ini, panggil dan lokasi. | Muktamad | Kemudian | 06 |
| REQ-13 | Pautan pesakit ialah token legap (opaque) yang tamat tempoh pada akhir hari servis; tiada akaun pesakit. | Muktamad | Skeleton | 08 |
| REQ-14 | Skrin pesakit, notifikasi dan pengumuman suara dalam Bahasa Melayu dan Bahasa Inggeris sahaja. Mandarin dan Tamil dikeluarkan daripada skop pada 11 Dis 2026 (keputusan pengguna). | Muktamad | Skeleton (skrin), Pilot (audio) | 06, 07 |

### Perjalanan dan giliran

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-15 | Journey engine menyusun stesen untuk hari tersebut berdasarkan peraturan yang boleh dikonfigurasi (Dependency, Last, Conditional, Load balancing, Virtual queue) tanpa perubahan kod. | Muktamad | Skeleton (Dependency, Last) | 03 |
| REQ-16 | Langkah farmasi diwujudkan secara automatik apabila HIS mengeluarkan preskripsi; pesakit dipanggil hanya apabila ubat telah sedia. | Muktamad | Skeleton | 03, 01 |
| REQ-17 | Langkah Kaunter Hasil dimasukkan selepas klinik dan sebelum farmasi apabila HIS merekodkan caj. | Muktamad (input daripada tinjauan kod HIS, OQ-06) | Pilot | 03, 05 |
| REQ-18 | Kategori keutamaan: warga emas (warganegara Malaysia 60+), OKU, pesara dan penderma darah dilayan di siri keutamaan di pendaftaran; warga emas, OKU dan mengandung membawa `WEIGHT_PRIORITY` di klinik; kecemasan atas arahan doktor terus ke hadapan. Disemak 8 Dis 2026. | Muktamad | Skeleton (pemberat), Pilot (siri) | 02 |
| REQ-19 | Nombor giliran `{series}{NNNN}` adalah unik bagi setiap fasiliti setiap hari setiap siri. | Muktamad | Skeleton | 02 |
| REQ-20 | Pesakit yang tidak muncul selepas `MAX_CALLS` panggilan menjadi no-show, ditahan (hold) dan kekal boleh dipanggil semula (recall); daftar masuk semula menyertai giliran kembali. | Muktamad | Skeleton | 02, 01 |

### Staf

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-21 | Panel panggilan di dalam skrin rekod pesakit HIS: call next, recall, skip, transfer, selesai ke stesen seterusnya; giliran langsung dengan label keutamaan dan kemajuan perjalanan. | Muktamad | Skeleton (staff-web sementara), Pilot (Vaadin 7) | 06, 04 |
| REQ-22 | Konsol kaunter pendaftaran: daftar masuk manual melalui MyKad atau MRN, keutamaan, stesen pertama, walk-in, cetak, SMS, grid pesakit-dalam-hospital, transfer, tambah stesen, benarkan kemasukan awal. | Muktamad | Pilot | 06, 04 |
| REQ-23 | Konsol farmasi: preskripsi bergerak Saringan → Penyediaan → Sedia; panggil ke kaunter pendispensan, recall, no-show; median dan P90 TAT. | Muktamad | Skeleton (peringkat, panggil), Pilot (penuh) | 06, 02 |
| REQ-24 | Staf log masuk dengan SSO CAS 3.6 yang sedia ada; setiap arahan staf direkodkan ke dalam jejak audit. | Muktamad | Pilot (log masuk dev dalam skeleton) | 08 |

### Paparan dan peranti

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-25 | TV ruang menunggu memaparkan nombor yang sedang dipanggil beserta bilik, dan panggilan terkini; nombor sahaja; pengumuman suara dalam BM dan EN (REQ-14); fallback polling apabila kemas kini langsung terputus. | Muktamad | Skeleton (visual), Pilot (audio) | 06, 04, 07 |
| REQ-26 | Paparan pintu bilik memaparkan nombor semasa dan tiga nombor seterusnya. | Muktamad | Skeleton | 06, 04 |
| REQ-27 | Kiosk beralih kepada fallback "sila ke kaunter" apabila luar talian; edge node bertindak sebagai relay bagi paparan dan menyimpan klip audio dalam cache semasa gangguan. | Muktamad | Pilot | 09 |

### Pentadbiran dan pengurusan

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-28 | Mengkonfigurasi fasiliti, stesen (kod HIS, titik servis, waktu operasi, kapasiti, status) dan peraturan penjujukan dalam skrin admin. | Muktamad | Pilot (data awal (seed) dalam skeleton) | 03, 06 |
| REQ-29 | Mengkonfigurasi saluran notifikasi, jadual, templat mesej (BM/EN, paling banyak `SMS_MAX_CHARS`, tiada nama atau diagnosis) dan kategori keutamaan. | Muktamad | Pilot | 07 |
| REQ-30 | Monitor integrasi HIS: status sambungan, bilangan mesej mengikut jenis, panggilan API, dead-letter queue dengan cuba semula (retry), log mesej. | Muktamad | Pilot | 05, 06 |
| REQ-31 | Dashboard KPI: daftar masuk, door-to-doctor, TAT farmasi, kadar no-show, kepuasan, median dan P90 masa menunggu bagi setiap stesen, nisbah push berbanding SMS, peta haba waktu puncak, amaran; drill-down hospital → jabatan → stesen. | Muktamad | Skeleton (API ringkasan), Pilot | 06, 09 |
| REQ-32 | Laporan dengan eksport PDF dan Excel serta e-mel berjadual (harian 17:00, bulanan). | Muktamad | Pilot | 06 |

### Integrasi

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-33 | Menerima temujanji, demografi pesakit, pesanan makmal, preskripsi dan caj daripada HIS melalui outbox di sisi HIS (atau HL7 di mana enjin antara muka wujud), dengan view baca-sahaja + CDC sebagai fallback. | Muktamad (mekanisme mengikut [ADR-0017](../../adr/0017-in-house-his-integration.md)) | Skeleton (mock), Pilot | 05 |
| REQ-34 | Menghantar ID Lawatan dan cap masa utama kepada HIS (SIU^S14 atau jadual milik QMS dalam skema HIS); tidak sekali-kali menulis ke jadual HIS yang sedia ada; tindakan HIS (membuka encounter, merekod bayaran) melalui panggilan servis HIS ([ADR-0019](../../adr/0019-auto-encounter-and-ipayment-at-check-in.md)). | Muktamad (mekanisme transport: OQ-02) | Skeleton (mock), Pilot | 05 |
| REQ-35 | Skrin staf dalam HIS memanggil REST API QMS dengan kelayakan servis dan identiti CAS; API menerima panggilan hanya daripada alamat pelayan HIS. | Muktamad | Pilot | 04, 08 |

### Notifikasi dan privasi

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-36 | Web Push ialah saluran utama; SMS dihantar apabila pesakit tiada langganan push atau push tidak sampai dalam tempoh `SMS_FALLBACK_SEC`. | Muktamad | Pilot | 07 |
| REQ-37 | Paparan awam memaparkan nombor sahaja; log dan mesej tidak sekali-kali mengandungi nombor IC atau diagnosis; nama disamarkan di mana seseorang pesakit boleh melihat nama pesakit lain; data diminimumkan dan dikekalkan mengikut polisi. | Muktamad | Skeleton | 08 |
| REQ-38 | Siri tiket dikonfigurasi bagi setiap lokasi pengeluaran: huruf, kaunter, pemilihan mengikut jabatan atau kategori keutamaan, pengalihan ke lokasi lain. Pendaftaran utama HSI menggunakan A (kaunter 1–4), B (5–7) dan C (8–10, kumpulan keutamaan), dan pergigian dialihkan ([sumber](../../source/hsi-registration-series-2026-12-08.md)). | Muktamad | Pilot | 02 |

### Daftar masuk sendiri, bayaran dan ketibaan

| Id | Keperluan | Status | Penyampaian | Spec |
|---|---|---|---|---|
| REQ-39 | Pesakit yang mempunyai temujanji dalam tempoh `CHECK_IN_WINDOW_MIN` boleh mendaftar masuk melalui telefon (poster QR) atau kiosk dengan MRN atau IC, dan HIS membuka encounter pesakit luar secara automatik. | Muktamad oleh HSI (9 Dis 2026, [sumber](../../source/hsi-self-payment-direction-2026-12-09.md)) | Pilot; **laluan kiosk dibina 10 Dis 2026** dengan HIS dan iPayment tiruan | 13 |
| REQ-40 | Fi pendaftaran yang dikira oleh HIS dibayar melalui iPayment (perbankan dalam talian, kad, e-dompet, DuitNow QR di kiosk); HIS merekod bayaran dan mengeluarkan resit rasmi. | Muktamad oleh HSI; pendaftaran iPayment OQ-22 | Pilot; **laluan kiosk dibina 10 Dis 2026** dengan HIS dan iPayment tiruan | 13 |
| REQ-41 | Nombor giliran dikeluarkan hanya apabila fi sifar atau bayaran disahkan; pesakit yang telah membayar sentiasa menerima nombor dan tidak perlu ke kaunter pendaftaran. | Muktamad | Pilot; **laluan kiosk dibina 10 Dis 2026** dengan HIS dan iPayment tiruan | 13, 02 |
| REQ-42 | Pesakit di luar tempoh, tanpa temujanji, dalam kategori yang tidak dibenarkan layan diri, atau yang bayarannya gagal pergi ke kaunter pendaftaran seperti biasa. | Muktamad (kategori: OQ-23) | Pilot; **laluan kiosk dibina 10 Dis 2026** dengan HIS dan iPayment tiruan | 13, 10 |
| REQ-43 | Apabila tiba di klinik atau mana-mana stesen lain, pesakit mengimbas kod QR tiket (slip atau telefon) di pengimbas kaunter, atau staf menaip nombor tiket, dan ketibaan direkod; panel panggilan menunjukkan siapa yang sudah tiba, dan sesebuah stesen boleh ditetapkan untuk memanggil pesakit yang sudah tiba sahaja. | Muktamad oleh HOD IT (10 Dis 2026, perkara 6, [sumber](../../source/hod-it-direction-2026-12-10.md)) | Pilot; **dibina 10 Dis 2026** (API-S22, API-A20, SCR-21) | 02, 04, 06 |

### Operasi staf dan paparan

| Id | Keperluan | Status | Penghantaran | Spesifikasi |
|---|---|---|---|---|
| REQ-44 | Staf boleh meletakkan bilik atau kaunter dalam keadaan rehat ("Rehat") dan menyambungnya semula ("Sambung"). Semasa rehat, call-next di titik itu ditolak, panel panggilan menyatakannya, dan paparan pintu menunjukkan "Rehat · Sila tunggu" tanpa nombor; titik servis tidak boleh berehat selagi ada pesakit yang dipanggil atau sedang dilayan di situ (EC-35). | Default | Pilot (dibina 11 Dis 2026) | 01, 02, 04, 06 |
| REQ-45 | Panel panggilan menunjukkan pesakit yang akan dipilih oleh call-next sekarang ("Seterusnya: A0024", atau tiada), dipilih dengan peraturan yang sama seperti call-next dan tanpa mengubah apa-apa. | Default | Pilot (dibina 11 Dis 2026) | 02, 04, 06 |
| REQ-46 | Grid panel panggilan boleh ditapis kepada pesakit yang sudah tiba di stesen ("Tiba sahaja", REQ-43). | Default | Pilot (dibina 11 Dis 2026) | 06 |
| REQ-47 | Skrin ketibaan kaunter menyenaraikan pesakit hari ini di stesen (nombor tiket, nama bersamar, masa temujanji, status, masa tiba atau "Belum tiba"), pesakit yang sudah tiba dahulu, dengan bilangan tiba dan belum tiba. | Default | Pilot (dibina 11 Dis 2026) | 06 |
| REQ-48 | Langkah pengenalan di kiosk menyediakan papan kekunci A–Z selain pad digit, supaya pengecam yang mengandungi huruf boleh ditaip. | Default | Pilot (dibina 11 Dis 2026) | 06 |
| REQ-49 | TV di ruang pendaftaran mengumpulkan panggilan mengikut siri tiket: satu lajur bagi setiap siri dalam warna siri bersama kaunternya, panggilan semasa dan tiga panggilan terakhir; TV klinik kekal dengan satu lajur bagi setiap stesen. | Default | Pilot (dibina 11 Dis 2026) | 02, 06 |

### Peraturan giliran, amaran dan laporan

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-50 | Tidak hadir automatik, bagi setiap stesen dan dimatikan secara lalai: pesakit yang dipanggil tetapi tidak dilayan dalam `CALL_TIMEOUT_MIN` selepas panggilan terakhir, selepas bilangan panggilan yang ditetapkan (lalai `MAX_CALLS`), diletakkan semula sekali di hujung senarai menunggu dengan nombor yang sama ("Diulang giliran") dan, pada kali berikutnya, dilepaskan sebagai tidak hadir; staf masih boleh memanggil semula pesakit itu. | Default | Pilot (dibina 11 Dis 2026) | 01, 02, 04, 06 |
| REQ-51 | Lewat tiba, bagi setiap stesen dan dimatikan secara lalai: pesakit yang daftar masuk (atau, jika ketibaan diwajibkan, mengimbas di kaunter) lebih daripada `LATE_ARRIVAL_MIN` selepas temujanji bagi stesen itu mengekalkan label kategorinya tetapi disusun dengan pemberat standard dari masa daftar masuk atau imbasan; panel panggilan dan tracker menunjukkan "Lewat". Pesakit segera dan walk-in tidak terjejas. | Default | Pilot (dibina 11 Dis 2026) | 01, 02, 04, 06 |
| REQ-52 | Amaran kapasiti klinik, bagi setiap stesen dan dimatikan secara lalai: apabila masa menunggu semasa yang paling lama atau bilangan yang menunggu mencapai had stesen, amaran dinaikkan kepada staf stesen (sepanduk panel panggilan) dan kepada pentadbir, dan dibersihkan apabila nilai turun di bawah `ALERT_CLEAR_RATIO` daripada had; amaran yang dinaikkan disimpan sebagai sejarah dan dieksport sebagai metrik. | Default | Pilot (dibina 11 Dis 2026) | 01, 02, 04, 06, 09 |
| REQ-53 | Laporan kepuasan pesakit daripada penilaian wajah di akhir lawatan (REQ-10): bagi setiap stesen bagi setiap hari bilangan penilaian, purata, taburan 1–5 dan kadar maklum balas, dengan jumlah fasiliti, trend harian dan muat turun CSV, untuk pentadbir dan pengurusan. | Default | Pilot (dibina 11 Dis 2026) | 04, 06 |

### Peringatan dan pengumuman suara

| Id | Keperluan | Status | Penghantaran | Spek |
|---|---|---|---|---|
| REQ-54 | Peringatan temujanji sehari sebelum melalui Web Push (bahagian satu hari REQ-02): di penjejak pesakit boleh meminta peringatan bagi temujanji akan datang pada telefon ini, dan mematikannya semula; sehari sebelum, pada `REMINDER_HOUR` dan di luar `QUIET_HOURS`, setiap pesakit yang mempunyai temujanji berjadual atau disahkan esok menerima satu peringatan yang menyebut klinik dan masa yang paling awal serta bilangan temujanji, dengan pautan daftar masuk sendiri bagi lokasi pengeluaran klinik itu (atau aplikasi pesakit); tidak pernah nama, MRN atau diagnosis. Pentadbir boleh mematikan tugas ini bagi setiap fasiliti, menjalankannya bagi sesuatu tarikh dan melihat hasilnya. | Default | Pilot (dibina 11 Dis 2026) | 01, 04, 06, 07, 08 |
| REQ-55 | TV ruang menunggu mengumumkan setiap panggilan dengan suara: bunyi loceng, kemudian BM, kemudian EN ("Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8." / "Number C, 0, 0, 0, 2. Please go to Counter 8."), dibina daripada klip rakaman dengan suara pelayar sebagai sandaran; pengumuman tidak pernah bertindih, panggilan lapuk dilangkau, panggilan semula disebut dua kali, bahasa dipilih bagi setiap TV, dan ayat yang sedang disebut dipaparkan pada skrin (bahagian audio REQ-14 dan REQ-25). | Default | Pilot (dibina 11 Dis 2026) | 06, 07, 09 |

### Daftar masuk melalui lokasi dan peneman

| Id | Keperluan | Status | Penghantaran | Spesifikasi |
|---|---|---|---|---|
| REQ-56 | Daftar masuk melalui telefon mengikut lokasi: pesakit yang mempunyai temujanji hari ini, yang telah menemuinya pada halaman poster (atau memegang pautan penjejak bagi lawatan PLANNED hari ini), boleh mendaftar masuk dengan menekan "Daftar masuk sekarang — anda di hospital"; telefon mengambil satu bacaan lokasi pada tekanan itu dan daftar masuk diterima hanya di dalam geofence fasiliti (`GEOFENCE_RADIUS_M`, toleransi sehingga `GEOFENCE_MAX_ACCURACY_M`), dengan tetingkap, kelayakan dan bayaran yang sama seperti laluan poster (REQ-05, REQ-41). Suis ini bagi setiap fasiliti dan dimatikan sehingga hospital mengesahkan titik tengahnya; koordinat tidak pernah disimpan atau dilog, hanya hasilnya. Tanpa lokasi, laluan poster sedia ada kekal tersedia dan ditanda `location_unverified` ([08 §4](08-security-pdpa.md)). | Default (HSI mengesahkan titik tengah dan jejari, OQ-30) | Pilot (dibina 11 Dis 2026) | 01, 04, 06, 08 |
| REQ-57 | Penjejakan oleh peneman: pesakit boleh berkongsi pautan baca sahaja bagi tiketnya sendiri dengan sehingga `COMPANION_MAX` peneman (ahli keluarga yang menunggu di tempat lain), melalui QR, salin atau helaian kongsi telefon, melihat pautan yang aktif dan membatalkan mana-mana daripadanya. Peneman melihat tiket, kedudukan, anggaran, perjalanan dan panggilan, boleh menghidupkan notifikasi pada telefonnya sendiri, dan melihat nama bertopeng sahaja; peneman tidak boleh menukar kehadiran, menjawab panggilan, menilai lawatan, mendaftar peringatan, berkongsi lagi, mendaftar masuk atau melepasi imbasan kaunter. Pautan tamat tempoh bersama pautan lawatan itu sendiri. | Default | Pilot (dibina 11 Dis 2026) | 01, 04, 06, 07, 08 |
| REQ-58 | Ramalan masa menunggu daripada sejarah (pelan hala tuju AI, ufuk "sekarang"): anggaran yang dipaparkan kepada pesakit ialah julat ("~15–25 min", median hingga P80) yang digabungkan daripada masa servis langsung hari ini dan sejarah stesen itu sendiri mengikut hari dan jam bagi `PREDICTION_HISTORY_WEEKS` minggu terakhir, dibahagi dengan bilangan bilik yang dibuka dan tidak berehat; kedua-dua sisi berpemberat mengikut bilangan pesakit yang dilayani hari ini (`PREDICTION_MIN_SAMPLES`), maka stesen tanpa sejarah mendapat anggaran langsung dan stesen yang belum memulakan hari mendapat sejarahnya ([02 §7](02-queue-algorithm.md)). Setiap anggaran membawa sumber (live, history, blend) dan keyakinan (high, medium, low; tracker menyatakan "Anggaran kasar" apabila low). Sentiasa julat, bukan janji tunggal. Profil menyimpan agregat sahaja dan dibina semula setiap malam di dalam `qms-core` ([ADR-0021](../../adr/0021-ai-model-hosting-and-data-minimisation.md)); pentadbir dan pengurusan membacanya mengikut stesen dan hari dan boleh membina semula. KPI: sekurang-kurangnya 70 % panggilan dalam julat yang dipaparkan, dibaca daripada `qms_prediction_abs_error_minutes`. Belum ada: sebab ringkas ("sejarah Isnin, 2 bilik dibuka"), julat pada slip kiosk dan TV. | Default (item pelan AI yang dibina sebelum keputusan Ketua IT; [ADR-0021](../../adr/0021-ai-model-hosting-and-data-minimisation.md) kekal Dicadangkan) | Pilot (dibina 11 Dis 2026: julat tracker, cip panel panggilan, halaman profil masa menunggu) | 01, 02, 04, 06, 09 |
| REQ-59 | Skor risiko tidak hadir (pelan hala tuju AI, ufuk "sekarang"): setiap temujanji membawa skor RENDAH / SEDERHANA / TINGGI yang diterbitkan daripada sejarah kehadiran pesakit itu sendiri, jarak masa tempahan, waktu slot, hari dan hasil peringatan; ia dipaparkan pada skrin ketibaan (SCR-12) dan menentukan siapa menerima peringatan kedua sehari sebelum (REQ-54). Skor tidak sekali-kali mengubah susunan giliran, keutamaan atau urutan panggilan. Ciri model tidak termasuk nama, MRN, IC dan telefon ([ADR-0021](../../adr/0021-ai-model-hosting-and-data-minimisation.md)); dimatikan secara lalai dan dihidupkan bagi setiap stesen dalam Tetapan. KPI: % tidak hadir berbanding garis dasar empat minggu pertama. | Dicadangkan (pelan AI) | Calon pilot (≈6 man-day, permintaan perubahan) · keputusan diminta 11 Dis 2026 | 02, 06, 07 |
| REQ-60 | Amaran anomali operasi (pelan hala tuju AI, ufuk "sekarang"): monitor pentadbir dan Prometheus menaikkan amaran apabila bilik yang dibuka dengan pesakit menunggu tidak memanggil lebih lama daripada ambang yang dipelajari atau ditetapkan sedangkan tidak berehat (REQ-44), apabila peranti terlepas heartbeat melebihi `ONLINE_WINDOW` (REQ-36), apabila kiosk melaporkan ralat berulang, atau apabila kadar kegagalan notifikasi melebihi ambangnya. Ambang datang daripada garis dasar stesen itu sendiri jika sejarah wujud dan daripada nilai lalai tetap jika tidak. Amaran sahaja: tiada tindakan automatik pada giliran. KPI: masa daripada kegagalan kepada amaran ≤ 5 minit; sifar insiden yang dilaporkan dahulu oleh klinik. | Dicadangkan (pelan AI) | Calon pilot · keputusan diminta 11 Dis 2026 | 09, 06 |

### Giliran makmal (hirisan Fasa 2)

| Id | Keperluan | Status | Penghantaran | Spesifikasi |
|---|---|---|---|---|
| REQ-61 | Giliran makmal (pengambilan darah), hirisan pertama Fasa 2: pesanan makmal daripada HIS (MSG-04 dengan ujian, bendera berpuasa, pra-klinik dan tunggu keputusan serta keutamaan) mencipta atau mengemas kini langkah LAB lawatan dan meletakkannya sebelum atau selepas klinik mengikut pesanan dan peraturan "makmal sebelum klinik" ([03 §3.1](03-journey-rules.md)); staf makmal memanggil pesakit ke kaunter pengambilan daripada konsol makmal yang memaparkan nama ujian (tidak sekali-kali keputusan) dan merekodkan "Sampel diambil", yang menyelesaikan langkah makmal; klinik yang menunggu keputusan kekal ditahan sehingga HIS melaporkan keputusan sedia (MSG-09) dan kemudian meneruskan di bawah **nombor giliran yang sama**; pesakit berpuasa diambil darah dahulu sehingga `FASTING_PRIORITY_UNTIL` ([02 §12](02-queue-algorithm.md)); tracker memberitahu pesakit kaunter, peraturan berpuasa dan bila untuk meneruskan ke klinik, dan tidak sekali-kali memaparkan nama ujian atau keputusan. | Default (sumber isyarat keputusan OQ-31) | Pilot (dibina 11 Dis 2026 terhadap HIS mock, lebih awal daripada Fasa 2; jurang EC-50..EC-53) | 01, 02, 03, 04, 05, 06, 09, 10 |
| REQ-62 | Kumpulan keluarga: seorang penjaga mendaftarkan beberapa pesakit (ibu bapa dengan dua anak) berturut-turut, di kiosk ("Daftar ahli keluarga seterusnya" pada skrin slip) atau di telefon ("Tambah ahli keluarga" pada penjejak, aliran QR poster). Daftar masuk berikutnya menamakan token penjejak ahli pertama (`group_token`) dan lawatan-lawatan itu menyertai satu `visit_group` dengan paling banyak `GROUP_MAX` = 4 ahli. Setiap ahli mengekalkan rekod pesakit, lawatan, tiket (siri yang sama di lokasi yang sama), encounter HIS, bayaran dan pautan penjejak sendiri; kumpulan tidak membawa data peribadi. Giliran mengekalkan ahli bersebelahan (`joined_at` terawal kumpulan menjadi sauh untuk semua ahli), bilik yang sedang memanggil atau melayan seorang ahli menghalang bilik lain memanggil adik-beradiknya, dan bilik yang menyelesaikan seorang ahli dalam 30 minit memanggil ahli seterusnya dahulu melainkan kepala senarai ialah kes segera ([02 §13](02-queue-algorithm.md)). Penjejak memaparkan tiket dan status setiap ahli dan bertukar antara mereka pada satu telefon (API-P20 mengeluarkan token setiap ahli); slip kiosk menyenaraikan nombor keluarga; grid staf memaparkan ikon keluarga. Pautan peneman tidak pernah melihat kumpulan dan tidak boleh mendaftarkan sesiapa. | Lalai | Pilot (dibina 11 Dis 2026) | 01, 02, 04, 06, 10 |

Keperluan peralihan `MG-01..MG-08` terdapat dalam [12-migration-iqms.md](12-migration-iqms.md); keperluan bukan fungsian dalam [09-nfr-operations.md](09-nfr-operations.md).

## 6. Glosari

| Bahasa Inggeris | Bahasa Melayu | Maksud di sini |
|---|---|---|
| Visit / Visit ID | Lawatan / ID Lawatan | Satu hari-pesakit di satu fasiliti; identiti giliran yang tunggal (REQ-01) |
| Ticket number | Nombor giliran | `{prefix}{NNNN}` yang dipaparkan kepada pesakit dan pada paparan; satu bagi setiap lawatan stesen |
| Station | Stesen | Tempat dengan giliran sendiri: makmal, klinik, Kaunter Hasil, farmasi, pendaftaran |
| Service point | Kaunter / Bilik | Bilik atau kaunter dalam sesebuah stesen yang melayani seorang pesakit pada satu masa |
| Journey | Perjalanan | Senarai stesen yang tersusun bagi satu lawatan |
| Journey step | Langkah | Satu stesen dalam perjalanan, dengan kebergantungan dan statusnya |
| Queue entry | Entri giliran | Tempat sesuatu lawatan dalam giliran satu stesen; membawa nombor giliran |
| Call / Recall / Skip | Panggil / Panggil semula / Langkau | Arahan staf ke atas entri giliran semasa |
| No-show | Tidak hadir | Pesakit tidak muncul selepas `MAX_CALLS` panggilan |
| Re-queue | Diulang giliran | Pesakit yang dipanggil diletakkan semula sekali di hujung senarai menunggu oleh peraturan tidak hadir automatik (REQ-50) |
| Companion | Peneman | Orang yang mengikuti tiket pesakit pada telefonnya sendiri melalui pautan baca sahaja (REQ-57) |
| Geofence | Kawasan lokasi | Bulatan di sekeliling titik tengah fasiliti yang di dalamnya telefon boleh mendaftar masuk melalui lokasi (REQ-56) |
| Late arrival | Lewat | Daftar masuk lebih daripada `LATE_ARRIVAL_MIN` selepas temujanji; disusun dengan pemberat standard (REQ-51) |
| Wait profile | Profil masa menunggu | Masa servis dan masa menunggu teragregat bagi setiap stesen, hari dan jam di belakang julat yang diramal (REQ-58) |
| Fasting | Berpuasa | Pesanan makmal yang memerlukan pesakit belum makan; pesakit sebegini diambil darah dahulu sehingga `FASTING_PRIORITY_UNTIL` (REQ-61) |
| Sample taken | Sampel diambil | Tindakan staf makmal yang merekodkan pengambilan dan menyelesaikan langkah makmal (REQ-61) |
| Result ready | Keputusan sedia | Isyarat HIS (MSG-09) yang melepaskan klinik yang menunggu keputusan makmal (REQ-61) |
| Virtual queue | Giliran maya | Pesakit menunggu di luar ruang menunggu dan dimaklumkan apabila gilirannya hampir tiba |
| Check-in window | Tetingkap daftar masuk | Tempoh sebelum temujanji yang membenarkan daftar masuk sendiri |
| Priority lane | Lorong keutamaan | Susunan berpemberat untuk pesakit warga emas, OKU dan mengandung |
| OKU | Orang Kurang Upaya | Orang kurang upaya (kategori keutamaan) |
| MRN | No. Rekod Perubatan | Nombor rekod perubatan daripada HIS |
| MyKad | MyKad | Kad pengenalan kebangsaan Malaysia, dibaca di kiosk |
| HIS | HIS | Sistem Maklumat Hospital (HIS@KKM), dikekalkan oleh pasukan projek |
| Interface spec (formerly ICD) | Spesifikasi antara muka | Spesifikasi antara muka HIS–QMS; dalaman kepada pasukan projek sejak 6 Dis 2026 |
| HIS-side outbox | Outbox HIS | Jadual dalam skema HIS yang diisi oleh kod HIS dalam transaksi yang sama dengan sesuatu perubahan, dibaca oleh `his-adapter` |
| TAT | Masa pusingan | Masa pusingan (farmasi: preskripsi diterima → ubat diserahkan) |
| Door-to-doctor | Pintu-ke-doktor | Daftar masuk → masuk ke bilik konsultasi |
| PDPA | Akta Perlindungan Data Peribadi | Akta Perlindungan Data Peribadi 2010; diguna pakai sebagai baseline kontrak |
| SQS | Smart Queue | Senario daftar masuk sendiri QR KKM: QR poster, tetingkap daftar masuk, carian IC, kemasukan awal |
| Edge node | Nod pinggir | Pelayan kecil dalam LAN hospital yang bertindak sebagai relay bagi paparan dan menyimpan cache audio |

## 7. Sumber

Indeks penyelesaian, ringkasan seni bina (EN/BM), papan putih penyelesaian, kanvas prototaip 20 skrin (EN/BM) dan dek cadangan bertarikh 4–6 Disember 2026; pengesahan skop daripada ketua projek pada 6 Disember 2026. SRS huluan, dokumen seni bina teknikal dan helaian hari-kerja (man-day): lihat [source/README.md](../../source/README.md).

---
*Keperluan diliputi oleh fail ini: daftar semua REQ-01..REQ-61 (definisi).*
