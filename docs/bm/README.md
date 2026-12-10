# Dokumentasi QMS HSI (Bahasa Melayu)

Folder ini merupakan cermin Bahasa Melayu bagi `docs/spec` dan `docs/plan`, dengan nama fail dan pengecam yang sama. Versi Inggeris ialah master mengikut [ADR-0016](../adr/0016-english-master-bm-mirror.md): setiap fail di sini diterjemahkan daripada versi Inggeris yang telah disemak dan diluluskan, dan jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai. Apabila teks Inggeris berubah, fail BM yang sepadan ditanda di bahagian atasnya dengan `> ⚠ Terjemahan belum dikemas kini`; fail yang membawa tanda tersebut sedang menunggu terjemahan semula dan kandungannya mungkin tidak lagi selari dengan master.

## Fail yang dicerminkan

| Fail | Keterangan |
|---|---|
| [spec/00-overview.md](spec/00-overview.md) | Gambaran keseluruhan sistem, pengesahan skop 6 Dis 2026 dan daftar keperluan fungsian sementara (`REQ-nn`) dengan tag penghantaran. |
| [spec/01-domain-model.md](spec/01-domain-model.md) | Model domain: entiti, atribut, hubungan, mesin keadaan dan invarian yang dirujuk oleh fail lain. |
| [spec/02-queue-algorithm.md](spec/02-queue-algorithm.md) | Algoritma giliran: kelayakan, penyusunan, tahanan virtual queue, pencetus *5 lagi*, pemasaan call/recall/skip/no-show, anggaran masa menunggu, penomboran giliran dan pemalar giliran. |
| [spec/03-journey-rules.md](spec/03-journey-rules.md) | Peraturan perjalanan: cara perjalanan sesuatu Lawatan dibina semasa check-in dan dimajukan sepanjang hari, lima jenis peraturan dan konfigurasinya, serta kelakuan tetingkap daftar masuk. |
| [spec/04-api.md](spec/04-api.md) | API: permukaan REST `qms-core` mengikut pemanggil, model pengesahan, model ralat dan katalog Server-Sent Event (SSE). |
| [spec/05-his-integration.md](spec/05-his-integration.md) | Integrasi HIS: pertukaran data dengan HIS, kontrak event kanonik (`MSG-nn`), titik tangkapan di sisi HIS, adapter mock dan senarai semak spesifikasi antara muka dalaman. |
| [spec/06-screens.md](spec/06-screens.md) | Skrin: katalog 20 skrin prototaip (`SCR-nn`) dengan tujuan, sasaran, data yang dipaparkan, tindakan serta endpoint dan event yang digunakan. |
| [spec/07-notifications.md](spec/07-notifications.md) | Notifikasi: saluran, jenis dan jadual notifikasi, fallback push-ke-SMS, templat mesej, bahasa dan pemalar notifikasi. |
| [spec/08-security-pdpa.md](spec/08-security-pdpa.md) | Keselamatan dan PDPA: identiti dan kelayakan, reka bentuk token pesakit, kawalan self check-in, klasifikasi dan peminimuman data, pengelogan dan audit, pengekalan dan asas perundangan. |
| [spec/09-nfr-operations.md](spec/09-nfr-operations.md) | Keperluan bukan fungsian dan operasi: `NFR-nn` sementara, tahap servis, kelakuan luar talian, kebolehcerapan, backup dan senarai runbook operasi. |
| [spec/10-edge-cases.md](spec/10-edge-cases.md) | Kes tepi dan soalan terbuka: daftar kes tepi (`EC-nn`) dengan kelakuan lalai yang diputuskan, dan soalan terbuka (`OQ-nn`) dengan pemilik dan tarikh jawapan diperlukan. |
| [spec/11-traceability.md](spec/11-traceability.md) | Kebolehjejakan: pemetaan antara keperluan, seksyen spesifikasi, skrin, endpoint, event dan ujian penerimaan. |
| [spec/12-migration-iqms.md](spec/12-migration-iqms.md) | Peralihan daripada iQMS: keperluan penggantian iQMS (`MG-nn`), kriteria go-live dan rollback, serta soalan penemuan. |
| [spec/13-self-payment.md](spec/13-self-payment.md) | Daftar masuk sendiri dengan encounter automatik dan bayaran iPayment (REQ-39..42). |
| [plan/01-walking-skeleton.md](plan/01-walking-skeleton.md) | Walking skeleton: inkremen binaan pertama, hirisan nipis hujung ke hujung yang membuktikan seni bina terhadap HIS mock, dengan ujian penerimaan (`T-nn`). |
| [plan/02-roadmap-24w.md](plan/02-roadmap-24w.md) | Pelan hala tuju pilot 24 minggu: fasa, pencapaian, aliran kerja, kebergantungan, agihan usaha dan risiko. |
| [plan/03-migration-cutover.md](plan/03-migration-cutover.md) | Runbook go-live: urutan operasi penukaran setiap klinik pilot daripada iQMS kepada QMS, senarai semak go-live, prosedur rollback dan pematian iQMS. |
| [plan/04-environments-cicd.md](plan/04-environments-cicd.md) | Persekitaran, CI/CD dan operasi: persekitaran daripada komputer pembangun hingga ke produksi, pipeline GitLab CI, konfigurasi dan rahsia, sandaran dan pemulihan, pemantauan dan proses keluaran. |
| [plan/05-backlog.md](plan/05-backlog.md) | Backlog: epik dan cerita yang diterbitkan daripada daftar keperluan, ditag mengikut inkremen penghantaran (Skeleton, Pilot, Later) dan disaizkan. |
| [plan/06-hardware-options.md](plan/06-hardware-options.md) | Nota perkakasan untuk cadangan: paparan pintu (Pilihan A/B, pemilihan bilik, PoE) dan pengimbas QR klinik (spesifikasi, sandaran), dengan masa pendahuluan dan keputusan untuk Ketua IT. |

## Nota

Pengecam (`REQ-`, `SCR-`, `API-`, `EV-`, `MSG-`, `EC-`, `OQ-`, `ADR-`, `T-`) dan pemalar bernama (contohnya `MAX_CALLS`, `SMS_FALLBACK_SEC`) tidak sekali-kali diterjemahkan. Ia dikekalkan sama seperti dalam versi Inggeris supaya rujukan silang antara fail dan skrip semakan dalam [docs/README.md](../README.md) terus berfungsi untuk kedua-dua bahasa.
