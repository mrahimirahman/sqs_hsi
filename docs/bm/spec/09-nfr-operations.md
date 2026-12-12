# 09 · Keperluan bukan fungsian dan operasi

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Skop:** keperluan bukan fungsian sementara (`NFR-nn`, akan dipetakan kepada SRS), tahap perkhidmatan, kelakuan luar talian, kebolehcerapan, backup dan senarai runbook operasi. Kawalan keselamatan ada dalam [08](08-security-pdpa.md); persekitaran dan pipeline dalam [plan/04](../plan/04-environments-cicd.md).

## 1. Keperluan bukan fungsian (sementara)

| Id | Bidang | Keperluan | Sasaran (pilot) | Sasaran (seluruh hospital) | Disahkan melalui |
|---|---|---|---|---|---|
| NFR-01 | Ketersediaan | Teras QMS dan paparan tersedia semasa waktu operasi fasiliti (07:00–18:00) | 99.0 % sebulan | 99.5 % sebulan | Uptime daripada semakan sintetik |
| NFR-02 | Kependaman: perintah staf | call-next, recall, serve-complete | p95 ≤ 300 ms di sisi pelayan, ≤ 1 s hujung ke hujung dalam skrin HIS | sama | Load test T-07; APM |
| NFR-03 | Kependaman: perambatan | Panggilan muncul pada TV, pintu dan tracker | ≤ 2 s selepas perintah (SSE); ≤ 10 s pada fallback polling | sama | T-09, T-10 |
| NFR-04 | Kependaman: check-in | Respons kiosk atau check-in kendiri | p95 ≤ 2 s | sama | T-04 |
| NFR-05 | Daya pemprosesan | Check-in dan perintah staf | 1,500 check-in/hari, puncak 250/jam, 5 stesen, 30 titik servis serentak | 10,000/hari, puncak 1,200/jam, 40 stesen | Load test dengan senario kanonik ×N |
| NFR-06 | Keserentakan | Strim SSE terbuka | 500 (tracker + peranti) | 5,000 | Ujian soak |
| NFR-07 | Ketahanan data | Tiada peralihan keadaan hilang setelah diakui | RPO 15 min (PITR), RTO 4 h | RPO 5 min, RTO 2 h | Latihan restore setiap suku tahun |
| NFR-08 | Luar talian: kiosk | Apabila API tidak dapat dicapai, kiosk memaparkan "Sila ke kaunter" dalam masa 5 s dan pulih secara automatik | diperlukan | diperlukan | Chaos test |
| NFR-09 | Luar talian: paparan | TV dan pintu beralih (fallback) kepada polling edge node; edge menyediakan keadaan terakhir yang diketahui dan audio cache hingga 4 h | diperlukan (edge dalam pilot) | diperlukan | Chaos test |
| NFR-10 | Luar talian: skrin staf | Skrin Vaadin memaparkan sepanduk sambungan dan mengekalkan senarai giliran terakhir sebagai baca sahaja apabila API tergendala | diperlukan | diperlukan | Chaos test |
| NFR-11 | Luar talian: HIS | Giliran berterusan tanpa HIS; acara keluar ditimbal (EC-04) | diperlukan | diperlukan | Varian T-03 |
| NFR-12 | Kebolehcerapan | Jejak (trace), metrik dan log berstruktur bagi setiap perkhidmatan dengan korelasi permintaan; dashboard bagi kesihatan giliran, sambungan HIS, notifikasi | diperlukan | diperlukan | Semakan |
| NFR-13 | Amaran | Amaran bagi pertumbuhan DLQ, HIS senyap > 10 min dalam waktu operasi, lag fan-out SSE > 5 s, penghunian stesen ≥ `HOLD_ON`, notifikasi gagal > 5 % | diperlukan | diperlukan | Ujian amaran |
| NFR-14 | Kebolehcapaian | Aplikasi pesakit memenuhi WCAG 2.1 AA; sasaran sentuh kiosk ≥ 44 px; kontras ≥ 4.5:1; label pembaca skrin | diperlukan | diperlukan | Audit axe, manual |
| NFR-15 | Bahasa | BM dan EN sahaja, di mana-mana (kiosk, PWA, audio TV, notifikasi); Mandarin dan Tamil dikeluarkan daripada skop pada 11 Dis 2026 (keputusan pengguna) | diperlukan | diperlukan | Semakan |
| NFR-16 | Sokongan pelayar | PWA: iOS 16.4+ Safari, Android Chrome dan Samsung Internet (2 tahun terakhir), desktop evergreen; kiosk dan paparan: mod kiosk Chromium | diperlukan | diperlukan | Makmal peranti |
| NFR-17 | Keserasian HIS | `qms-client` dikompil dan berjalan pada Java 8 tanpa kebergantungan transitif pada `jakarta.*`, Spring atau Vaadin | diperlukan | diperlukan | Binaan CI pada JDK 8 |
| NFR-18 | Masa | Semua pelayan dan peranti disegerakkan melalui NTP; masa pelayan menjadi rujukan muktamad (EC-16); zon waktu fasiliti Asia/Kuala_Lumpur | diperlukan | diperlukan | Pemantauan |
| NFR-19 | Kebolehselenggaraan | Sempadan Spring Modulith disahkan dalam CI; liputan ujian unit dan integrasi ≥ 70 % pada `qms-core`; ujian kontrak bagi adapter HIS dan spesifikasi OpenAPI | diperlukan | diperlukan | Gate CI |
| NFR-20 | Data kapasiti | Pertanyaan KPI merangkumi 12 bulan dikembalikan dalam ≤ 5 s | diperlukan | diperlukan | Ujian pertanyaan |
| NFR-21 | Keselamatan | Kawalan dalam [08](08-security-pdpa.md); OWASP ASVS tahap 2 bagi API awam | diperlukan | diperlukan | Semakan keselamatan, Trivy, Sonar |
| NFR-22 | Kebolehsokongan | Hypercare 4 minggu selepas cutover dengan kehadiran di tapak; runbook bagi setiap amaran | diperlukan | diperlukan | Semakan |

## 2. Tahap perkhidmatan dan bajet ralat

| Perkhidmatan | SLI | SLO (pilot) |
|---|---|---|
| API perintah staf | Kadar kejayaan 2xx/4xx berbanding 5xx | 99.9 % |
| Fan-out SSE | Acara dihantar dalam masa 2 s | 99 % |
| Halaman tracker | Dimuatkan dalam masa 3 s pada 4G | 95 % |
| HIS masuk | Mesej digunakan dalam masa 60 s selepas diterima | 99 % dalam waktu operasi |
| Notifikasi | Push atau SMS dihantar dalam masa 90 s selepas pencetus | 98 % |

## 3. Mod terhad

| Kegagalan | Kelakuan | Pemulihan |
|---|---|---|
| Awan tidak dapat dicapai dari hospital | Kiosk: mod kaunter (NFR-08). TV/pintu: edge node menyediakan keadaan terakhir dan memainkan klip cache (NFR-09). Staf: sepanduk baca sahaja (NFR-10). Tracker: masih berfungsi dari luar hospital. | Automatik apabila sambungan pulih; edge menyegerak semula daripada outbox |
| Redis tergendala | Susunan masih dikira dalam teras; unjuran dibina semula semasa mula semula; klien SSE menerima snapshot EV-01 | Automatik |
| RabbitMQ tergendala | Outbox menyimpan acara; relay disambung semula; acara HIS beratur di sisi vendor | Automatik |
| PostgreSQL utama tergendala | Failover ke replika (RTO 4 h pilot, diautomasikan kemudian) | Runbook RB-03 |
| HIS tergendala | EC-04 | Amaran monitor; penambahan stesen secara manual |
| Gateway SMS tergendala | Notifikasi FAILED; amaran; TV dan pintu kekal | Cuba semula apabila gateway pulih |

## 4. Kebolehcerapan

- SDK OpenTelemetry dalam setiap perkhidmatan Java dan aplikasi Angular (web vitals, ralat API); jejak disampel 10 % (100 % bagi ralat); dieksport ke pengumpul platform → Prometheus dan Grafana (jejak ke Tempo atau Jaeger).
- Dashboard: *Kesihatan giliran* (entri mengikut keadaan bagi setiap stesen, kependaman panggilan, penghunian, tahanan), *Sambungan HIS* (metrik [05 §10](05-his-integration.md)), *Notifikasi* ([07 §6](07-notifications.md)), *Platform* (JVM, DB, Redis, MQ), *Peranti* (heartbeat, minit luar talian).
- Log: JSON, dengan `request_id`, `facility`, `station_id`, `actor` (ID sahaja); tidak sekali-kali IC, nama atau telefon ([08 §6](08-security-pdpa.md)).
- Metrik perniagaan diterbitkan daripada CallEvent, bukan daripada log.
- Amaran kapasiti stesen (REQ-52, [02 §11](02-queue-algorithm.md)), dibina 11 Dis 2026 dalam `qms-core` (nama Prometheus; belum ada pada dashboard Grafana):

| Metrik | Jenis | Label | Maksud |
|---|---|---|---|
| `qms_station_wait_alert` | gauge | `station` | 1 selagi amaran WAIT aktif di stesen, jika tidak 0 |
| `qms_station_queue_length_alert` | gauge | `station` | 1 selagi amaran QUEUE_LENGTH aktif, jika tidak 0 |
| `qms_station_longest_wait_minutes` | gauge | `station` | Masa menunggu semasa paling lama dalam kalangan entri WAITING, dikemas kini setiap `ALERT_EVAL_SEC` |
| `qms_station_alerts_raised_total` | counter | `station`, `kind` | Amaran kapasiti yang dinaikkan |

- Ramalan masa menunggu (REQ-58, [02 §7.1](02-queue-algorithm.md)), dibina 11 Dis 2026 dalam `qms-core` (belum ada pada dashboard Grafana):

| Metrik | Jenis | Label | Maksud |
|---|---|---|---|
| `qms_prediction_abs_error_minutes` | ringkasan taburan (baldi 1–120 min) | `station` | \|anggaran yang dipaparkan semasa menyertai − masa menunggu sebenar hingga panggilan pertama\| dalam minit, direkodkan pada panggilan pertama; farmasi dikecualikan. Bahagian di bawah jalur P80 menghampiri sasaran REQ-58 (70 % panggilan dalam julat yang dipaparkan) |

## 5. Backup dan pemulihan

- PostgreSQL: pengarkiban WAL berterusan dengan pemulihan titik masa (point-in-time recovery); dump logik setiap malam disimpan 30 hari; latihan restore setiap suku tahun ke dalam persekitaran UAT.
- Redis ialah unjuran dan tidak memerlukan backup; baris gilir RabbitMQ tahan lasak tetapi berumur pendek (outbox ialah sumber kebenaran).
- Konfigurasi (stesen, peraturan, templat) dieksport ke repositori selepas setiap perubahan melalui API-A01..A05 supaya sesuatu persekitaran boleh dibina semula daripada kod.

## 6. Runbook (akan ditulis semasa fasa pembinaan)

| Id | Runbook |
|---|---|
| RB-01 | Antara muka HIS senyap atau DLQ bertumbuh |
| RB-02 | Stesen melebihi kapasiti, tahanan maya (virtual hold) diaktifkan |
| RB-03 | Failover dan restore pangkalan data |
| RB-04 | Peranti luar talian (kiosk, TV, pintu, edge) |
| RB-05 | Kegagalan notifikasi dan isu gateway SMS |
| RB-06 | Memutar kunci peranti, kunci JWT, kunci VAPID, kelayakan gateway |
| RB-07 | Sapuan akhir hari tidak berjalan; lawatan dibiarkan terbuka |
| RB-08 | Rollback ke iQMS bagi satu klinik ([12](12-migration-iqms.md)) |

## 7. Audio TV: aset dan peranti (11 Dis 2026)

Nota operasi bagi pengumuman suara (REQ-55; tingkah laku dalam [07 §9](07-notifications.md)).

| Topik | Nota |
|---|---|
| Aset | `frontend/apps/tv-display/public/audio`: `manifest.json`, `chime.wav`, `ms/` dan `en/` dengan 58 klip setiap satu (kira-kira 2.5 MB sebagai WAV). Dibekalkan bersama binaan aplikasi TV; menggantikan klip bermaksud membina semula dan melancarkan semula aplikasi TV. MP3 atau OGG diterima jika laluan dalam `manifest.json` diubah. |
| Klip pemegang tempat | Klip dalam repositori adalah sintetik dan ditanda `placeholder` dalam `manifest.json`. Merakam klip sebenar (BM dan EN, satu penutur bagi setiap bahasa, dipangkas, dinormalkan) ialah tugas HSI sebelum go-live (OQ-29); senarainya ada dalam `public/audio/README.md`. |
| Bendera kiosk | TV menjalankan Chrome atau Chromium dalam mod kiosk dengan `--autoplay-policy=no-user-gesture-required`, supaya bunyi dimainkan selepas but semula tanpa sentuhan. Tanpanya TV memaparkan lapisan "Hidupkan bunyi" sehingga seseorang menyentuh skrin (TV tanpa skrin sentuh memerlukan tetikus sekali). |
| Tetapan setiap peranti | `?audio=on\|off` dan `?voice=…` dalam URL permulaan TV. Bunyi datang daripada setiap peranti TV: di kawasan dengan beberapa TV, hidupkan audio bagi satu TV bagi setiap zon audio (empat zon dalam pilot HSI) dan matikan bagi yang lain, supaya panggilan tidak kedengaran dua kali secara tidak serentak. |
| Luar talian | Service worker menyimpan cache `/audio/**` (`ngsw-config.json`), maka pengumuman terus dimainkan semasa gangguan (NFR-09). Nod pinggir belum menyimpan cache audio. |
| Masa | Panggilan yang lebih lama daripada `ANNOUNCE_MAX_AGE_SEC` dilangkau dengan membandingkan masa event dengan jam TV, maka TV memerlukan NTP (NFR-18); TV yang jamnya terlalu cepat akan melangkau panggilan. |
| Suara pelayar | Sandaran bagi klip yang tiada menggunakan suara sistem pengendalian; BM memerlukan suara Melayu (`ms-*`) yang dipasang, jika tidak BM senyap bagi ayat itu. |

## 8. Tugas berjadual (11 Dis 2026)

Tugas latar dalam `qms-core`, disenaraikan untuk runbook (RB-07 meliputi sapuan yang tidak berjalan). Selang masa ialah pemalar [02](02-queue-algorithm.md) dan [07](07-notifications.md) jika ada; semuanya berjalan dalam zon waktu fasiliti (NFR-18).

| Tugas | Bila | Fungsi | Spesifikasi |
|---|---|---|---|
| Projeksi susunan | setiap `PROJECTION_TICK_SEC` | Mengira semula projeksi pangkat Redis dan anggaran tracker | [02 §3](02-queue-algorithm.md) |
| Pelepasan tahanan maya | setiap 60 s | Melepaskan entri yang ditahan melebihi `MAX_HOLD_MIN` | [02 §4](02-queue-algorithm.md) |
| Sapuan tidak hadir automatik | setiap `AUTO_NO_SHOW_SWEEP_SEC` | Mengulang giliran atau melepaskan pesakit yang dipanggil di stesen yang menghidupkan peraturan | [02 §6.1](02-queue-algorithm.md) |
| Penilaian amaran kapasiti | setiap `ALERT_EVAL_SEC` | Menaikkan dan membersihkan amaran stesen | [02 §11](02-queue-algorithm.md) |
| Peringatan sehari sebelum | setiap `REMINDER_TICK_SEC`, bertindak pada `REMINDER_HOUR` di luar `QUIET_HOURS` | Menghantar peringatan esok; membersihkan langganan pesakit yang tidak digunakan | [07 §8](07-notifications.md) |
| Sapuan akhir hari | setiap 10 minit, bertindak pada waktu tutup terakhir hari itu + 1 jam | Lawatan terbuka → ABANDONED (EC-10) | [03 §4](03-journey-rules.md) |
| Binaan semula profil masa menunggu | setiap malam pada 02:15 waktu fasiliti (property cron `hqs.queue.prediction-rebuild-cron`); atas permintaan melalui API-A26 | Menggantikan `station_wait_profile` daripada `PREDICTION_HISTORY_WEEKS` minggu terakhir; larian yang gagal dilog dan profil sebelumnya terus digunakan | [02 §7.1](02-queue-algorithm.md) |
| Waktu potong berpuasa makmal | setiap minit | Menggunakan semula pemberat berpuasa di stesen LAB dan membuangnya pada `FASTING_PRIORITY_UNTIL`, walaupun giliran makmal tidak berubah | [02 §12](02-queue-algorithm.md) |

---
*Keperluan diliputi: REQ-27 (luar talian), REQ-31 (kapasiti pertanyaan KPI), REQ-52 (metrik amaran kapasiti), REQ-55 (operasi audio TV), REQ-58 (metrik ketepatan ramalan, tugas binaan semula), REQ-61 (tugas waktu potong berpuasa), NFR-01..NFR-22 (definisi).*
