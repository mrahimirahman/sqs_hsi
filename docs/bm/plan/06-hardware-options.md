# Nota perkakasan untuk cadangan: paparan pintu dan pengimbas QR klinik

Disediakan 10 Dis 2026 untuk keputusan Ketua IT mengenai pilihan tambahan dalam dek cadangan SQS (slaid "Pilihan tambahan"). Harga ialah anggaran pasaran Malaysia Disember 2026 termasuk pemasangan dan waranti; kuantiti disahkan melalui tinjauan tapak pada minggu 1–3 ([02-roadmap-24w](02-roadmap-24w.md)). Tiada apa-apa di sini mengubah skop asas RM748,500. **Diputuskan 11 Dis 2026:** Ketua IT meluluskan skop dan bajet serta Pilihan A (paparan pintu di 10 bilik paling sibuk), jumlah RM768,450; senarai bilik dan PoE ditetapkan semasa tinjauan ([source/hod-it-approval-2026-12-11](../../source/hod-it-approval-2026-12-11.md)).

## 1. Pengimbas QR klinik (dalam skop asas, 6 × RM800 = RM4,800)

**Kenapa.** Perkara 6 Ketua IT: pesakit yang tiba di klinik mendaftar masuk di kaunter klinik dengan mengimbas QR pada slip tiket atau pada penjejak telefon, supaya klinik melihat siapa yang sebenarnya telah tiba (REQ-43, dibina: API-S22, skrin SCR-21, langkah e2e `clinic-arrival`).

**Apa dia.** Pengimbas kod bar 2D di atas kaki bebas tangan, dalam mod papan kekunci USB: ia menaip teks yang diimbas ke medan yang berfokus dan menekan Enter. Tiada pemacu dan tiada perisian pada PC kaunter; halaman konsol staf *Ketibaan* (`/staff/arrive/{station}`) dibuka dalam pelayar dengan medan berfokus. Pengimbas yang sama boleh diangkat dan digunakan secara pegang tangan.

| Keperluan | Nilai |
|---|---|
| Simbologi | Pengimej 2D (QR, Data Matrix) dan 1D; membaca dari skrin telefon (LCD/OLED, kecerahan rendah, pelindung skrin) dan dari kertas terma |
| Antara muka | Papan kekunci USB-HID; akhiran Enter (CR); susun atur papan kekunci US |
| Kaki | Kaki persembahan dengan auto-sense (bebas tangan), boleh pegang tangan |
| Kabel | ≥ 1.5 m, USB-A |
| Persekitaran | Dalam bangunan, pencahayaan pendarfluor dan LED; 8 jam/hari |
| Kelas rujukan | Zebra DS2278/DS2208, Honeywell Voyager 1470g/1472g, Newland FR20/FR27, Datalogic QuickScan QD2500 (RM600–RM1,000 dengan kaki) |
| Kuantiti | 6 kaunter klinik + 1 simpanan (dalam set alat ganti) |

**Sandaran.** Kaunter boleh menaip nombor tiket dan bukannya mengimbas (larian e2e melakukan ini pada imbasan kedua), jadi pengimbas yang rosak tidak pernah menghalang ketibaan. Pintu ketibaan bagi setiap stesen (`arrival_required`, API-A20) dihidupkan hanya selepas pengimbas dipasang.

**Keputusan diperlukan.** Tiada; sudah termasuk. Sahkan enam kaunter klinik semasa tinjauan dan sama ada mana-mana klinik memerlukan kaunter kedua.

## 2. Paparan pintu (Pilihan A atau B)

**Kenapa.** Paparan TV dikeluarkan atas arahan Pengarah. Paparan pintu kemudiannya menjadi satu-satunya tanda visual panggilan bagi pesakit tanpa telefon pintar, terutamanya warga emas: ia memaparkan nombor yang dipanggil ke bilik ini, "Sila masuk", dan nombor seterusnya. Aplikasi paparan pintu sudah dibina dalam walking skeleton (langkah e2e `door-free`, `door-enter`).

**Apa dia.** Panel papan tanda komersial 10.1" di sebelah pintu bilik, dikuasakan melalui Ethernet (satu kabel, tiada titik kuasa), menjalankan pelayar mod kiosk yang membuka URL pintu bilik tersebut. Peranti didaftarkan dengan kunci peranti dalam Tetapan; ia menstrim daripada `qms-core` dan berundur ke polling jika strim disekat (mekanisme yang sama diuji untuk TV dalam langkah `tv-polling-fallback`).

| Keperluan | Nilai |
|---|---|
| Panel | 10.1" IPS 1280×800, 350–400 nit, penarafan komersial 24/7, landskap |
| Kuasa dan rangkaian | PoE (802.3af); VESA 75 atau pendakap dinding di sebelah pintu pada 1.5 m |
| Perisian | Pelayar kiosk Android atau Linux, auto-mula ke URL pintu, but semula jauh |
| Kelas rujukan | Qbic TD-1050, siri ProDVX APPC-10, siri Philips 10BDL (RM1,100–RM1,600 dengan pendakap) |
| Bagi setiap bilik | RM1,500 paparan, pendakap dan pemasangan + RM400 titik rangkaian dengan PoE = RM1,900; pilihan di bawah termasuk kontingensi 5 % |

**PoE.** Jika suis klinik sudah membekalkan PoE, tiada apa-apa lagi diperlukan. Jika tidak, sama ada penyuntik PoE bagi setiap bilik (kira-kira RM120) atau satu suis PoE 8-port bagi setiap klinik (kira-kira RM900). Tinjauan mengesahkan perkara ini; titik rangkaian RM400 mengambil kira penyuntik.

**Kandungan yang dipaparkan.** Nombor yang sedang dipanggil, bilik dan doktor, dua nombor seterusnya, status (Buka, Rehat, Tutup), dwibahasa BM/EN; tidak pernah nama pesakit (PDPA, [08-security-pdpa](../spec/08-security-pdpa.md) §5).

### Pilihan seperti dalam dek

| Pilihan | Bilik | Kos (RM, termasuk kontingensi 5 %) | Jumlah baharu (RM) | Dalam RM770,000? |
|---|---|---|---|---|
| Tiada | 0 | 0 | 748,500 | Ya, baki RM21,500 |
| A · 10 bilik klinik paling sibuk | 10 | 19,950 | 768,450 | Ya, baki RM1,550 |
| B · semua bilik klinik pakar | 21 | 41,900 | 790,400 | Tidak, lebih RM20,400 |
| A sekarang, 11 bilik lagi dalam Fasa 2 (laboratori / seluruh hospital) | 10 + 11 | 19,950 sekarang, ≈ 21,950 kemudian | 768,450 sekarang | Ya |

Cadangan: **A sekarang**; bilik selebihnya menyertai Fasa 2, apabila laboratori dan seluruh hospital ditambah.

### Memilih 10 bilik untuk Pilihan A

Susun 21 bilik klinik pakar mengikut kriteria ini, daripada bilangan temujanji HIS tiga bulan terakhir dan lawatan tinjauan:

1. Pesakit sehari (tertinggi dahulu).
2. Tiada garis pandangan dari kerusi menunggu ke pintu bilik atau ke kaunter klinik.
3. Bahagian pesakit berumur 60 tahun ke atas (Klinik Perubatan, Mata dan Ortopedik biasanya tertinggi).
4. Sekurang-kurangnya dua bilik di setiap klinik perintis, supaya setiap klinik mempunyai corak yang kelihatan.

Ketua klinik mengesahkan senarai sebelum pesanan dibuat. Bilik tanpa paparan masih berfungsi: telefon pesakit, panggilan audio dan panggilan kaunter kekal.

## 3. Masa pendahuluan

| Item | Pesan menjelang | Masa pendahuluan | Dipasang menjelang |
|---|---|---|---|
| Pengimbas QR | Minggu 4 | 1–2 minggu | Minggu 6 |
| Paparan pintu dan pendakap | Minggu 6 | 4–6 minggu (import) | Minggu 13, sebelum integrasi dan UAT (minggu 15–18) |
| Titik rangkaian dan PoE | Minggu 4 (selepas tinjauan) | 2 minggu, bersama pengkabelan kiosk | Minggu 8 |

## 4. Keputusan untuk Ketua IT

| Keputusan | Pilihan | Cadangan |
|---|---|---|
| Paparan pintu | Tiada · A (10 bilik) · B (21 bilik) | A — **diluluskan oleh Ketua IT pada 11 Dis 2026** |
| Senarai bilik untuk A | Mengikut kriteria di atas · senarai daripada klinik | Kriteria, disahkan oleh ketua klinik |
| PoE untuk paparan | Suis PoE sedia ada · penyuntik · satu suis PoE bagi setiap klinik | Diputuskan semasa tinjauan |
| Model pengimbas | Mana-mana pengimbas 2D USB-HID dengan kaki | Satu model untuk kesemua enam dan simpanan |
| Pemasangan | Vendor pengkabelan · unit IT | Vendor pengkabelan, bersama pengkabelan kiosk pada minggu 4–8 |

Berkaitan: [spec/02 §10](../spec/02-queue-algorithm.md) (pintu ketibaan), [spec/06](../spec/06-screens.md) (SCR-21 ketibaan kaunter, paparan pintu), [source/hod-it-direction-2026-12-10](../../source/hod-it-direction-2026-12-10.md).
