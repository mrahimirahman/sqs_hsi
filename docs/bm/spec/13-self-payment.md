# 13 · Daftar masuk sendiri dengan encounter automatik dan bayaran sendiri

**Memiliki:** aliran bayaran sendiri semasa daftar masuk (REQ-39..REQ-42): bila QMS meminta HIS membuka encounter, bagaimana fi dikutip melalui iPayment, bila nombor giliran dikeluarkan, dan apa berlaku jika mana-mana langkah gagal. Siri tiket kekal dalam [02 §8](02-queue-algorithm.md); titik tangkapan HIS kekal dalam [05](05-his-integration.md); skrin disenaraikan dalam [06](06-screens.md).

**Sumber:** arahan Pengarah Hospital, disahkan oleh pegawai penghubung HSI pada 9 Dis 2026 ([rekod sumber](../../source/hsi-self-payment-direction-2026-12-09.md)). Keputusan: [ADR-0019](../../adr/0019-auto-encounter-and-ipayment-at-check-in.md).

## 1. Aliran yang disahkan HSI

1. Pesakit mengimbas kod QR (poster di pintu masuk atau kiosk) dan mencari dengan MRN atau IC.
2. Jika temujanji hari ini berada dalam tempoh daftar masuk (`CHECK_IN_WINDOW_MIN`, 60 minit), HIS membuka encounter secara automatik dan pesakit membayar fi pendaftaran.
3. Pesakit menerima nombor giliran.

Di luar tempoh, tanpa temujanji, atau jika mana-mana langkah di bawah gagal, pesakit pergi ke kaunter pendaftaran seperti biasa.

## 2. Siapa buat apa

| Langkah | Pemilik | Nota |
|---|---|---|
| Kenal pasti pesakit dan temujanji | QMS (API-D01 / API-P01 sedia ada) | Carian yang sama seperti daftar masuk hari ini |
| Semak tempoh dan peraturan kelayakan | QMS | Tempoh, status temujanji, tiada encounter terbuka, kategori bayaran dibenarkan layan diri (§4) |
| Buka encounter dan bil | **HIS**, melalui panggilan servis HIS baharu (§5) | Menggunakan semula laluan pendaftaran pesakit luar yang sudah mencipta `encounters` dan `bill_master` dalam satu transaksi; HIS mengira fi dan pengecualian |
| Kutip bayaran | **iPayment** (Jabatan Akauntan Negara), halaman bayaran dihoskan | FPX / DuitNow perbankan dalam talian, kad, e-dompet, DuitNow QR. QMS tidak melihat data kad atau bank |
| Rekod bayaran dan resit rasmi | **HIS**, melalui panggilan servis kedua | Menggunakan semula `insertBillPaymentWithReceipt` dengan mod bayaran baharu untuk iPayment; hasil direkod seperti biasa |
| Keluarkan nombor giliran | QMS | Hanya selepas bayaran disahkan, atau terus jika fi sifar |
| Langkau kaunter pendaftaran | Perjalanan QMS | Lawatan berbayar bermula di klinik; peraturan FIRST tidak terpakai |

## 3. Jujukan

```mermaid
sequenceDiagram
  actor P as Pesakit (telefon atau kiosk)
  participant Q as qms-core
  participant H as Servis HIS (hiskkm)
  participant I as iPayment (JANM)
  P->>Q: kenal pasti (MRN atau IC)
  Q-->>P: temujanji hari ini, dalam tempoh: "Daftar & bayar"
  P->>Q: sahkan
  Q->>H: buka encounter (reserve_id, kunci idempoten)
  H-->>Q: encounter_id, bill_master_id, amaun, dikecualikan?
  alt amaun = 0 (dikecualikan)
    Q-->>P: nombor giliran
  else amaun > 0
    Q->>I: cipta bayaran (rujukan bil, amaun, URL kembali + callback)
    I-->>P: halaman bayaran (FPX, kad, e-dompet, DuitNow QR)
    P->>I: bayar
    I->>Q: callback (ditandatangani) + kembali pelayar
    Q->>I: semak status semula (tidak bergantung pada pelayar sahaja)
    Q->>H: rekod bayaran (bill_master_id, rujukan iPayment, amaun)
    H-->>Q: no resit
    Q-->>P: nombor giliran + no resit
  end
```

## 4. Kelayakan bayaran sendiri (disemak sebelum HIS dipanggil)

| Peraturan | Default | Pemilik jawapan |
|---|---|---|
| Temujanji hari ini, status SCHEDULED atau CONFIRMED, bermula dalam `CHECK_IN_WINDOW_MIN` | 60 minit sebelum, hingga tamat sesi klinik | Muktamad oleh HSI ("dalam 1 jam") |
| Tiada encounter terbuka bagi temujanji ini | Jika ada, terus ke nombor giliran (sudah didaftar) | Peraturan QMS |
| Kategori bayaran dibenarkan layan diri | Warganegara fi biasa dan pesakit dikecualikan; warga asing, GL, deposit dan FPP ke kaunter | OQ-23 |
| Butiran pesakit lengkap dalam HIS (IC, alamat, kategori bayaran) | Jika tidak, kaunter | Peraturan QMS; HIS melaporkan apa yang kurang |
| Bayaran sendiri dihidupkan bagi lokasi pengeluaran | `self_payment_enabled` bagi setiap lokasi (skrin tetapan) | Admin |

## 5. Panggilan servis HIS (baharu, pihak HIS)

HIS tiada endpoint REST hari ini ([05 §2](05-his-integration.md)). Dua endpoint kecil ditambah pada backend HIS, hanya boleh dicapai dari alamat pelayan QMS dengan kelayakan klien, dan kedua-duanya idempoten pada kunci QMS.

| Id | Panggilan | Fungsi | Pulangan |
|---|---|---|---|
| HIS-01 | `POST /his-api/v1/encounters/from-appointment` | Membuka encounter pesakit luar bagi `reserve_id` melalui proses yang sama seperti skrin pendaftaran, bayaran dibiarkan terbuka; menulis baris outbox (ENC_A01, DFT_P03) seperti biasa | `encounter_id`, `bill_master_id`, `amount_due`, `exempt`, `payment_category`, atau kod sebab jika tidak boleh |
| HIS-02 | `POST /his-api/v1/bills/{bill_master_id}/payments` | Merekod bayaran iPayment dengan resit, mod bayaran baharu `IPAYMENT`, rujukan transaksi iPayment dan masa bayar; merekod hasil | `receipt_no`, `bill_payment_id` |
| HIS-03 | `POST /his-api/v1/encounters/{encounter_id}/cancel-unpaid` | Hanya jika pesakit meninggalkan bayaran dan hospital mahu pendaftaran sendiri belum berbayar dibatalkan (OQ-25) | status |

Setiap panggilan membawa `Idempotency-Key`; ulangan memulangkan hasil pertama. HIS menyimpan jejak auditnya sendiri; QMS merekod panggilan dan hasil pada Lawatan.

## 6. Status bayaran (QMS)

`PaymentIntent`: satu bagi setiap Lawatan dan bil.

| Status | Maksud | Seterusnya |
|---|---|---|
| CREATED | Bil diketahui, permintaan iPayment belum dibuat | PENDING, NOT_REQUIRED |
| NOT_REQUIRED | Amaun sifar (dikecualikan) | — |
| PENDING | Pesakit dihantar ke iPayment | PAID, FAILED, EXPIRED, CANCELLED |
| PAID | iPayment disahkan melalui callback atau semakan semula | RECORDED |
| RECORDED | HIS memulangkan nombor resit; nombor giliran dikeluarkan | — |
| RECORD_FAILED | Dibayar di iPayment tetapi panggilan HIS gagal | Dicuba semula setiap minit; amaran selepas 3 cubaan; tidak dicaj dua kali |
| FAILED / CANCELLED / EXPIRED | Tidak dibayar (ditolak, dibatalkan pesakit, `PAYMENT_TIMEOUT_MIN` tamat) | Cubaan baharu, atau kaunter |

Nombor giliran hanya dikeluarkan daripada NOT_REQUIRED atau RECORDED. Pesakit yang telah membayar tidak sekali-kali dibiarkan tanpa nombor: RECORD_FAILED tetap mengeluarkan nombor (bayaran selamat di iPayment dan rekod HIS dicuba semula), dan kaunter melihat kes ini dalam monitor.

## 7. Pemalar (default, boleh diubah dalam tetapan)

| Nama | Default | Maksud |
|---|---|---|
| `CHECK_IN_WINDOW_MIN` | 60 | Tempoh daftar masuk sedia ada ([02](02-queue-algorithm.md)) |
| `PAYMENT_TIMEOUT_MIN` | 15 | Masa di halaman iPayment sebelum niat bayaran tamat |
| `PAYMENT_REQUERY_SEC` | 30 | Selang semakan status semula semasa PENDING tanpa callback |
| `PAYMENT_MAX_ATTEMPTS` | 3 | Cubaan bagi setiap Lawatan sebelum pesakit dihantar ke kaunter |

## 8. Saluran

- **Telefon pesakit (laluan utama):** poster QR membuka PWA pesakit; halaman iPayment dibuka dalam pelayar yang sama dan kembali ke penjejak.
- **Kiosk:** kiosk memaparkan **DuitNow QR** iPayment untuk diimbas pesakit dengan aplikasi bank atau e-dompet, jadi terminal kad tidak diperlukan. Bayaran kad di kiosk memerlukan terminal bayaran bagi setiap kiosk dan tidak termasuk dalam skop ini.
- **Kaunter:** tidak berubah; tunai dan semua kes yang dikecualikan oleh §4.

## 9. Resit, penyesuaian dan bayaran balik

- Nombor resit rasmi datang daripada HIS (HIS-02) dan dipaparkan di telefon dan slip kiosk. Sama ada iPayment juga mengeluarkan e-resit sendiri kepada pesakit ialah OQ-24.
- Penyesuaian harian: laporan penyelesaian iPayment dipadankan dengan baris `bill_payment` HIS bermod `IPAYMENT`; ketidakpadanan dipaparkan dalam laporan untuk unit kewangan.
- Bayaran balik (temujanji dibatalkan selepas bayaran, bayaran berganda) dibuat melalui proses kewangan hospital dalam HIS dan iPayment, bukan oleh QMS (OQ-25).

## 10. Keselamatan dan privasi

- Tiada data kad, bank atau e-dompet melalui QMS; iPayment menghoskan halaman.
- Amaun sentiasa datang daripada HIS; pelayar tidak menghantar amaun.
- Callback iPayment disahkan (tandatangan atau checksum seperti ditetapkan iPayment) dan disahkan semula melalui semakan pelayan sebelum HIS-02 dipanggil.
- HIS-01..03 hanya menerima panggilan dari alamat pelayan QMS dengan kelayakan klien; setiap panggilan diaudit.
- Rekod bayaran menyimpan Lawatan, rujukan bil, amaun, rujukan iPayment dan masa; tiada nombor IC.

## 11. Kes sempadan

EC-26..EC-31 dalam [10](10-edge-cases.md).

## 12. Dibina dalam walking skeleton (10 Dis 2026)

| Bahagian | Status |
|---|---|
| Laluan kiosk: "Daftar masuk & bayar", pesakit dikecualikan terus mendapat nombor, skrin bayaran dengan QR gerbang, polling 2 saat, batal ke kaunter, resit pada slip | Dibina: API-D10 `POST /device/kiosk/self-checkin`, API-D11 `GET /device/kiosk/payments/{id}`, API-D12 batal; skrin kiosk SCR-22; migrasi V6 (`payment_intent`, `visit.self_paid`, `issuing_location.self_payment_enabled`) |
| Kelayakan (§4) | Dibina: tempoh, sudah daftar masuk, kod sebab HIS, kategori bayaran (lalai CITIZEN sahaja), suis bagi setiap lokasi (API-A16 `self_payment_enabled`, tab tetapan) |
| Callback gerbang dan semakan semula (§3, §10) | Dibina: API-X01 `POST /payments/ipayment/callback` mengesahkan tandatangan HMAC-SHA256 dan sentiasa menyemak semula status sebelum HIS-02; sapuan 30 saat menyemak semula niat PENDING dan menamatkannya (EC-28) |
| HIS-01 dan HIS-02 (§5) | Ditiru dalam his-adapter (`/mock/his-api/v1`): fi RM1.00 bagi warganegara, dikecualikan 60+ dan pesara, FOREIGN RM40 ke kaunter; HIS-02 merekod resit. Endpoint HIS sebenar ialah E3.12 |
| iPayment (§8) | Ditiru dalam his-adapter (`/mock/ipayment`): cipta, halaman dihoskan dengan Bayar / Batal, callback ditandatangani, status, batal. Format permintaan dan callback sebenar menunggu pendaftaran JANM (OQ-22); hanya `HttpIpaymentGateway` mengetahui bentuknya |
| Pesakit yang membayar sentiasa mendapat nombor (§6) | Dibina: kegagalan HIS-02 meninggalkan RECORD_FAILED, nombor tetap dikeluarkan, sapuan mencuba semula sehingga `PAYMENT_MAX_ATTEMPTS` (EC-26) |
| Perjalanan | Dibina: lawatan berbayar sendiri melangkau peraturan FIRST (kaunter pendaftaran) |
| Laluan telefon (SCR-10): QR poster → `/daftar?lokasi=…&kod=…` dalam aplikasi pesakit → MRN atau IC → kad temujanji → "Daftar masuk & bayar" → iPayment pada telefon yang sama → penjejak. Tiada kiosk, tiada akaun | Dibina 10 Dis 2026 (petang): API-A21 `GET /admin/issuing-locations/{code}/poster` (kod poster diterbitkan daripada rahsia pelayan, tiada lajur baharu), API-P01 `POST /public/appointments/lookup` (poster salah → 403; 5 carian gagal per alamat per jam → 429), API-P15 `POST /public/self-checkin` (202 → `pay_url`; 201 jika dikecualikan atau lokasi tidak mengutip fi); laluan aplikasi pesakit `/daftar`; WalkingSkeletonIT 9; langkah e2e poster-qr … phone-paid-tracker |
| Monitor kaunter bagi rekod gagal, laporan penyesuaian, bayaran balik | Belum |

Ujian: WalkingSkeletonIT 8 dengan tiruan dalam proses (`hqs.payment.mode=fake`); bab Playwright "daftar masuk sendiri dengan bayaran" (suis tetapan, dikecualikan, berbayar, bukan warganegara, baris bayaran HIS).

*Keperluan diliputi: REQ-39, REQ-40, REQ-41, REQ-42.*
