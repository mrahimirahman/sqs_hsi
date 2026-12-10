# Pelan 03 · Runbook go-live (penggantian iQMS)

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Tujuan:** urutan operasi untuk menukar setiap klinik pilot daripada iQMS kepada QMS, berserta senarai semak go-live, jaring keselamatan rollback dan pematian iQMS. Keperluan dan kriteria terdapat dalam [spec/12-migration-iqms.md](../spec/12-migration-iqms.md). Tiada migrasi data iQMS dan tiada pelaksanaan selari (perubahan skop 6 Dis 2026).

## 1. Garis masa tugas peralihan

| Mgg | Tugas | Pemilik | Hasil |
|---|---|---|---|
| 1–3 | Inventori perkakasan dan klinik (MG-01): klinik yang menggunakan iQMS, volum, TV, pencetak, kiosk, poster dengan QR | Pegawai perhubungan IT HSI + PM | Helaian inventori; OQ-13 dijawab |
| 3–6 | Keputusan perkakasan bagi setiap peranti (MG-03): guna semula, kemas kini, ganti; pesan peranti gantian | IT HSI | Pelan peranti; senarai pembelian |
| 10–14 | Bahan latihan untuk staf kaunter, klinik, farmasi dan super-user (MG-07); draf papan tanda dalam empat bahasa | Ketua perubahan | Slaid, kad rujukan pantas, poster |
| 13–16 | Pasang paparan dan pencetak di klinik pilot pertama bersebelahan peranti iQMS | IT HSI, frontend | Peranti didaftarkan (API-A06), heartbeat hijau |
| 15–18 | Sesi latihan staf bagi setiap klinik; UAT dengan staf yang sama | Ketua perubahan, QA | Kehadiran; pengesahan UAT |
| 17 | Raptai rollback di lantai klinik selepas waktu operasi (MG-06) | Semua | Laporan raptai; RB-08 disahkan |
| 19 | Persekitaran produksi sedia (OQ-14); release HIS dengan skrin QMS dan outbox di-deploy di HSI (OQ-15) | Platform, Ketua HIS | Rekod release |
| 19 (Jum) | Go/no-go bagi klinik 1 | Jawatankuasa pemandu | Rekod keputusan |
| 20 (Isn) | Go-live klinik 1; iQMS dimatikan bagi klinik tersebut; poster diganti | Semua | Senarai semak go-live ditandatangani |
| 20 (Rab–Jum) | Go/no-go dan go-live bagi klinik pilot selebihnya dan farmasi, satu klinik setiap hari | Jawatankuasa pemandu, semua | Senarai semak |
| 21–24 | Hypercare di tapak; semakan KPI harian; tetingkap rollback terbuka bagi setiap klinik (empat minggu dari go-live masing-masing) | Pasukan hypercare | Log harian |
| 24+ | Keputusan pematian (MG-08) setelah setiap klinik stabil selama empat minggu | HOD IT | Pengesahan |

## 2. Senarai semak go-live (bagi setiap klinik)

**Kriteria go** ([spec/12 §3](../spec/12-migration-iqms.md)) disahkan pada hari Jumaat sebelumnya. Pada pagi go-live:

1. Sahkan release HIS dengan modul QMS telah beroperasi di HSI dan outbox menghasilkan event bagi kod klinik berkenaan (SCR-18).
2. Daftarkan peranti klinik dalam QMS; sahkan heartbeat dan satu panggilan ujian pada TV dan pintu.
3. Matikan iQMS bagi klinik ini (paparan dan pengeluaran nombor giliran); kekalkan pemasangannya sepanjang tetingkap rollback.
4. Gantikan poster dan slip; ubah hala kod QR lama jika masih ada yang dalam edaran (MG-04).
5. Super-user log masuk ke panel HIS; panggilan percubaan dengan nombor giliran ujian; nombor giliran ujian dibatalkan.
6. Buka klinik pada QMS; pembantu lantai bertugas sepanjang minggu tersebut.
7. Rekodkan waktu go-live dalam log keputusan; mulakan tetingkap rollback empat minggu.

## 3. Prosedur rollback (RB-08)

Pencetus disenaraikan dalam [spec/12 §3](../spec/12-migration-iqms.md). Langkah-langkah, sasaran di bawah 60 minit:

1. Sister klinik mengumumkan pertukaran; pembantu lantai memandu pesakit ke kaunter.
2. IT HSI mengaktifkan semula iQMS bagi klinik tersebut; paparan iQMS dihidupkan.
3. Kaunter mengeluarkan nombor giliran iQMS; pesakit yang sudah memegang nombor giliran QMS dilayan mengikut urutan `joined_at` QMS mereka (senarai daripada SCR-12).
4. QMS kekal berjalan dalam mod baca sahaja bagi klinik tersebut (stesen PAUSED) supaya data KPI terpelihara.
5. Tiket insiden dibuka; semakan pasca insiden dalam tempoh tiga hari bekerja; go-live semula hanya selepas tindakan daripada semakan tersebut ditutup.

## 4. Komunikasi

| Sasaran | Mesej | Bila | Saluran |
|---|---|---|---|
| Staf klinik dan farmasi | Apa yang berubah pada hari go-live; di mana panel berada; siapa yang perlu dihubungi | Latihan minggu 17, peringatan sehari sebelum | Taklimat, kad rujukan pantas |
| Pesakit | Satu nombor untuk sepanjang hari; tunggu di mana sahaja; semak telefon | Dari minggu 19 | Poster, skrin kiosk, pengaki SMS peringatan |
| HOD IT dan pengarah | Keputusan go/no-go, insiden, snapshot KPI | Setiap minggu sepanjang minggu 19–24 | Halaman status, jawatankuasa pemandu |

## 5. Mematikan iQMS (MG-08)

1. Sahkan setiap klinik pilot telah melepasi tetingkap empat minggu tanpa rollback.
2. IT HSI memutuskan tentang pengarkiban data iQMS dan lesen; QMS tidak memerlukan sebarang data tersebut.
3. Hentikan perkhidmatan iQMS bagi klinik pilot; kekalkannya bagi klinik bukan pilot sehingga Fasa 3.
4. Tutup epik peralihan.
